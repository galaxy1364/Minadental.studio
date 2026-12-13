# Unverified Capabilities

1. **Physical PC-POS USB Hardware Bridge**: Tested via TCP socket simulation and mock response payloads; physical device USB/Serial drivers require client-side Capacitor native plugins in production APK/IPA.
2. **Live SMS Telecommunication Gateway Dispatch**: Tested via batch queue stubs; live SMS delivery relies on active KaveNegar / Melipayamak API merchant credentials in production environment variables.
3. **Physical iOS WebKit Automation**: Automated via headless Chromium engine and manual configuration verification; physical iOS mobile execution must be verified via signed `.mobileconfig` and TestFlight IPA distribution.
