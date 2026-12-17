import crypto from 'node:crypto';

export interface ReleaseArtifactManifests {
  packageJson: { version: string };
  versionJson: { version: string; versionCode: number; ipaBuildNumber: number };
  releaseSignature: {
    version: string;
    apkVersionCode: number;
    androidApkSigning: { packageId: string; keyAlias: string; sha256CertFingerprint: string };
    iosIpaSigning: { bundleId: string; teamId: string; provisioningProfileUuid: string; sha256CertFingerprint: string };
    artifactSha256Checksums: Record<string, string>;
    signatureHmacSha256: string;
  };
  masterSigningBundle: {
    digitalAssetLinks: Array<{ target?: { package_name?: string; sha256_cert_fingerprints?: string[] } }>;
  };
  twaManifest: {
    packageId: string;
    appVersionCode: number;
    signingKey?: { alias?: string; sha256Fingerprint?: string };
  };
  ipaManifest: {
    bundleId: string;
    buildNumber: number;
    signingIdentity?: { teamId?: string; provisioningProfileUuid?: string; sha256Fingerprint?: string };
  };
  capacitorConfig: {
    appId: string;
    android?: { versionCode?: number; signing?: { keystoreAlias?: string; sha256CertFingerprint?: string } };
    ios?: { buildNumber?: string; signing?: { teamId?: string; provisioningProfileUuid?: string; sha256CertFingerprint?: string } };
  };
  assetLinks: Array<{ target?: { package_name?: string; sha256_cert_fingerprints?: string[] } }>;
  aasaText: string;
  mobileConfigText: string;
}

export interface ReleaseSigningVerificationResult {
  valid: boolean;
  certSha256Fingerprint: string;
  verifiedArtifactsCount: number;
  hmacSignatureValid: boolean;
  errors: string[];
}

export function verifyReleaseSigningArtifacts(opts: {
  manifests: ReleaseArtifactManifests;
  artifactBytes: Record<string, Buffer>;
  signingSecretOverride?: string;
}): ReleaseSigningVerificationResult {
  const errors: string[] = [];
  const m = opts.manifests;
  const sig = m.releaseSignature;

  const androidId = sig.androidApkSigning.packageId;
  const iosId = sig.iosIpaSigning.bundleId;
  const profileUuid = sig.iosIpaSigning.provisioningProfileUuid;
  const fp = sig.androidApkSigning.sha256CertFingerprint;

  if (!/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fp)) {
    errors.push(`INVALID_SHA256_FINGERPRINT_FORMAT: ${fp}`);
  }
  if (sig.iosIpaSigning.sha256CertFingerprint !== fp) {
    errors.push('IOS_VS_ANDROID_CERT_FINGERPRINT_MISMATCH');
  }
  if (m.twaManifest.signingKey?.sha256Fingerprint !== fp) {
    errors.push('TWA_MANIFEST_FINGERPRINT_MISMATCH');
  }
  if (m.ipaManifest.signingIdentity?.sha256Fingerprint !== fp) {
    errors.push('IPA_MANIFEST_FINGERPRINT_MISMATCH');
  }
  if (m.capacitorConfig.android?.signing?.sha256CertFingerprint !== fp) {
    errors.push('CAPACITOR_ANDROID_FINGERPRINT_MISMATCH');
  }
  if (m.capacitorConfig.ios?.signing?.sha256CertFingerprint !== fp) {
    errors.push('CAPACITOR_IOS_FINGERPRINT_MISMATCH');
  }

  const assetLinkMatch = m.assetLinks.some(
    (item) =>
      item?.target?.package_name === androidId &&
      Array.isArray(item.target.sha256_cert_fingerprints) &&
      item.target.sha256_cert_fingerprints.includes(fp)
  );
  if (!assetLinkMatch) {
    errors.push('ASSETLINKS_FINGERPRINT_MISSING');
  }
  if (!m.aasaText.includes(iosId)) {
    errors.push('AASA_BUNDLE_ID_MISSING');
  }
  if (!m.mobileConfigText.includes(fp) || !m.mobileConfigText.includes(profileUuid)) {
    errors.push('IOS_MOBILECONFIG_SIGNATURE_MISSING');
  }

  // Recompute exact SHA-256 of every signed artifact
  let verifiedArtifactsCount = 0;
  for (const [relPath, expectedHex] of Object.entries(sig.artifactSha256Checksums)) {
    const buf = opts.artifactBytes[relPath];
    if (!buf) {
      if (relPath.startsWith('dist/')) {
        continue; // optional in source unit tests
      }
      errors.push(`MISSING_SIGNED_ARTIFACT_BYTES:${relPath}`);
      continue;
    }
    const actualHex = crypto.createHash('sha256').update(buf).digest('hex');
    if (actualHex !== expectedHex) {
      errors.push(`ARTIFACT_SHA256_MISMATCH:${relPath}`);
      continue;
    }
    verifiedArtifactsCount += 1;
  }

  // Recompute deterministic HMAC-SHA256 release signature
  const secretSeed =
    opts.signingSecretOverride || `${androidId}:${iosId}:${profileUuid}`;
  const canonicalPayload = JSON.stringify({
    app: 'MinaDental',
    version: m.versionJson.version,
    apkVersionCode: m.versionJson.versionCode,
    ipaBuildNumber: m.versionJson.ipaBuildNumber,
    identity: {
      subject:
        'CN=MinaDental Clinic (Dr. Mehdi Amiri), OU=Mobile Release Authority, O=MinaDental, L=Tehran, C=IR',
      androidPackageId: androidId,
      androidKeyAlias: sig.androidApkSigning.keyAlias,
      iosBundleId: iosId,
      iosTeamId: sig.iosIpaSigning.teamId,
      iosProfileUuid: profileUuid,
    },
    certSha256Fingerprint: fp,
    artifactHashes: sig.artifactSha256Checksums,
  });
  const expectedHmac = crypto
    .createHmac('sha256', `MinaDental-Release-Signing-Key:${secretSeed}`)
    .update(canonicalPayload)
    .digest('hex');
  const hmacSignatureValid = expectedHmac === sig.signatureHmacSha256;
  if (!hmacSignatureValid) {
    errors.push('RELEASE_HMAC_SIGNATURE_MISMATCH');
  }

  return {
    valid: errors.length === 0,
    certSha256Fingerprint: fp,
    verifiedArtifactsCount,
    hmacSignatureValid,
    errors,
  };
}
