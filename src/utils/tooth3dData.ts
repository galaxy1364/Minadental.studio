import type { EndoCanalRecord } from '../types/clinic';

export type ToothMorphologyClass = 'incisor' | 'canine' | 'premolar' | 'molar';

export interface ToothCuspDef {
  nameFa: string;
  nameEn: string;
  x: number;
  z: number;
  height: number;
  radius: number;
}

export interface ToothCanal3DPath {
  id: string;
  label: string;
  points: Array<[number, number, number]>; // crown orifice -> apex
  radiusTop: number;
  radiusBottom: number;
}

export interface ToothAnatomicalSpec {
  palmerCode: string;
  toothClass: ToothMorphologyClass;
  nameFa: string;
  isUpper: boolean;
  crownWidth: number; // Mesiodistal scale
  crownDepth: number; // Buccolingual scale
  crownHeight: number;
  cervicalRadius: number;
  pulpChamberCenterY: number;
  pulpChamberRadiusX: number;
  pulpChamberRadiusZ: number;
  pulpChamberHeight: number;
  pulpHorns: Array<[number, number, number]>;
  cusps: ToothCuspDef[];
  roots: Array<{
    id: string;
    label: string;
    points: Array<[number, number, number]>;
    baseRadius: number;
    apexRadius: number;
  }>;
  canals: ToothCanal3DPath[];
}

export function getToothMorphologySpec(
  toothPalmer: string,
  customCanals?: EndoCanalRecord[]
): ToothAnatomicalSpec {
  const parts = String(toothPalmer || 'UR 6').trim().split(/\s+/);
  const quad = (parts[0] || 'UR').toUpperCase();
  const num = (parts[1] || '6').toUpperCase();
  const isUpper = quad === 'UR' || quad === 'UL';
  const signX = quad === 'UR' || quad === 'LR' ? 1 : -1;

  // Class determination (Permanent 1..8, Primary A..E)
  let toothClass: ToothMorphologyClass = 'molar';
  if (['1', '2', 'A', 'B'].includes(num)) toothClass = 'incisor';
  else if (['3', 'C'].includes(num)) toothClass = 'canine';
  else if (['4', '5'].includes(num)) toothClass = 'premolar';

  if (toothClass === 'incisor') {
    const isCentral = num === '1' || num === 'A';
    const nameFa = isCentral ? 'ثنایای میانی (Central Incisor)' : 'ثنایای طرفی (Lateral Incisor)';
    return {
      palmerCode: toothPalmer,
      toothClass,
      nameFa,
      isUpper,
      crownWidth: isCentral ? 0.92 : 0.76,
      crownDepth: 0.62,
      crownHeight: 1.25,
      cervicalRadius: 0.34,
      pulpChamberCenterY: 0.42,
      pulpChamberRadiusX: 0.14,
      pulpChamberRadiusZ: 0.09,
      pulpChamberHeight: 0.46,
      pulpHorns: [
        [-0.12 * signX, 0.72, 0.0],
        [0.12 * signX, 0.72, 0.0],
      ],
      cusps: [
        { nameFa: 'لبه مزیواینسایزال', nameEn: 'Mesioincisal', x: 0.24 * signX, z: 0.02, height: 0.18, radius: 0.26 },
        { nameFa: 'لبه دیستواینسایزال', nameEn: 'Distoincisal', x: -0.24 * signX, z: 0.02, height: 0.16, radius: 0.25 },
        { nameFa: 'سینگولوم پالاتال/لینگوال', nameEn: 'Cingulum', x: 0, z: -0.22, height: -0.35, radius: 0.28 },
      ],
      roots: [
        {
          id: 'R1',
          label: 'تک‌ریشه قدامی',
          points: [
            [0, -0.05, 0],
            [0, -0.75, 0.02],
            [-0.04 * signX, -1.55, 0.0],
            [-0.08 * signX, -2.15, -0.03],
          ],
          baseRadius: 0.32,
          apexRadius: 0.055,
        },
      ],
      canals: mapCanalsToPaths(customCanals, [
        {
          id: 'Single',
          label: customCanals?.[0]?.canalName || 'Single Canal',
          points: [
            [0, 0.35, 0],
            [0, -0.5, 0.01],
            [-0.04 * signX, -1.45, 0],
            [-0.07 * signX, -2.08, -0.02],
          ],
          radiusTop: 0.065,
          radiusBottom: 0.024,
        },
      ]),
    };
  }

  if (toothClass === 'canine') {
    return {
      palmerCode: toothPalmer,
      toothClass,
      nameFa: 'نیش (Canine)',
      isUpper,
      crownWidth: 0.88,
      crownDepth: 0.78,
      crownHeight: 1.32,
      cervicalRadius: 0.38,
      pulpChamberCenterY: 0.4,
      pulpChamberRadiusX: 0.15,
      pulpChamberRadiusZ: 0.13,
      pulpChamberHeight: 0.52,
      pulpHorns: [[0, 0.85, 0.04]],
      cusps: [
        { nameFa: 'نوک کاسپ نیش', nameEn: 'Cusp Tip', x: 0, z: 0.06, height: 0.36, radius: 0.32 },
        { nameFa: 'سینگولوم', nameEn: 'Cingulum', x: 0, z: -0.26, height: -0.32, radius: 0.26 },
      ],
      roots: [
        {
          id: 'R1',
          label: 'ریشه طویل نیش',
          points: [
            [0, -0.05, 0],
            [0, -0.9, 0.02],
            [-0.05 * signX, -1.8, 0.0],
            [-0.1 * signX, -2.55, -0.04],
          ],
          baseRadius: 0.36,
          apexRadius: 0.055,
        },
      ],
      canals: mapCanalsToPaths(customCanals, [
        {
          id: 'Single',
          label: customCanals?.[0]?.canalName || 'Canine Canal',
          points: [
            [0, 0.35, 0],
            [0, -0.65, 0.01],
            [-0.04 * signX, -1.75, 0],
            [-0.09 * signX, -2.45, -0.03],
          ],
          radiusTop: 0.068,
          radiusBottom: 0.025,
        },
      ]),
    };
  }

  if (toothClass === 'premolar') {
    const isTwoRooted = isUpper && num === '4';
    const baseRoots: ToothAnatomicalSpec['roots'] = isTwoRooted
      ? [
          {
            id: 'RB',
            label: 'ریشه باکال',
            points: [
              [0, -0.02, 0.16],
              [0, -0.65, 0.28],
              [-0.03 * signX, -1.45, 0.34],
              [-0.06 * signX, -2.02, 0.3],
            ],
            baseRadius: 0.25,
            apexRadius: 0.05,
          },
          {
            id: 'RP',
            label: 'ریشه پالاتال',
            points: [
              [0, -0.02, -0.16],
              [0, -0.65, -0.28],
              [-0.02 * signX, -1.42, -0.33],
              [-0.04 * signX, -1.98, -0.28],
            ],
            baseRadius: 0.25,
            apexRadius: 0.05,
          },
        ]
      : [
          {
            id: 'R1',
            label: 'ریشه پرمولر',
            points: [
              [0, -0.02, 0],
              [0, -0.75, 0.02],
              [-0.04 * signX, -1.55, 0],
              [-0.08 * signX, -2.12, -0.02],
            ],
            baseRadius: 0.35,
            apexRadius: 0.055,
          },
        ];

    const defaultCanals: ToothCanal3DPath[] = isTwoRooted
      ? [
          {
            id: 'B',
            label: 'Buccal (B)',
            points: [
              [0, 0.34, 0.12],
              [0, -0.6, 0.27],
              [-0.04 * signX, -1.45, 0.33],
              [-0.06 * signX, -1.96, 0.29],
            ],
            radiusTop: 0.055,
            radiusBottom: 0.022,
          },
          {
            id: 'P',
            label: 'Palatal (P)',
            points: [
              [0, 0.34, -0.12],
              [0, -0.6, -0.27],
              [-0.02 * signX, -1.42, -0.32],
              [-0.04 * signX, -1.92, -0.27],
            ],
            radiusTop: 0.058,
            radiusBottom: 0.022,
          },
        ]
      : [
          {
            id: 'Single',
            label: 'Single Canal',
            points: [
              [0, 0.36, 0],
              [0, -0.65, 0.01],
              [-0.04 * signX, -1.5, 0],
              [-0.07 * signX, -2.05, -0.02],
            ],
            radiusTop: 0.062,
            radiusBottom: 0.024,
          },
        ];

    return {
      palmerCode: toothPalmer,
      toothClass,
      nameFa: `پرمولر ${num === '4' ? 'اول' : 'دوم'}`,
      isUpper,
      crownWidth: 0.94,
      crownDepth: 1.04,
      crownHeight: 1.12,
      cervicalRadius: 0.44,
      pulpChamberCenterY: 0.35,
      pulpChamberRadiusX: 0.18,
      pulpChamberRadiusZ: 0.26,
      pulpChamberHeight: 0.42,
      pulpHorns: [
        [0, 0.72, 0.2],
        [0, 0.66, -0.2],
      ],
      cusps: [
        { nameFa: 'کاسپ باکال', nameEn: 'Buccal Cusp', x: 0, z: 0.28, height: 0.34, radius: 0.34 },
        {
          nameFa: isUpper ? 'کاسپ پالاتال' : 'کاسپ لینگوال',
          nameEn: isUpper ? 'Palatal Cusp' : 'Lingual Cusp',
          x: 0,
          z: -0.28,
          height: 0.29,
          radius: 0.33,
        },
      ],
      roots: baseRoots,
      canals: mapCanalsToPaths(customCanals, defaultCanals),
    };
  }

  // ==================== MOLAR (6, 7, 8, D, E) ====================
  if (isUpper) {
    // Upper Molar: 3 roots (MB, DB, Palatal) + up to 4 canals (MB, MB2, DB, P)
    const defaultUpperCanals: ToothCanal3DPath[] = [
      {
        id: 'MB',
        label: 'MB (مزیوباکال)',
        points: [
          [0.2 * signX, 0.36, 0.22],
          [0.24 * signX, -0.52, 0.3],
          [0.14 * signX, -1.25, 0.32],
          [0.02 * signX, -1.9, 0.26],
        ],
        radiusTop: 0.052,
        radiusBottom: 0.02,
      },
      {
        id: 'MB2',
        label: 'MB2',
        points: [
          [0.18 * signX, 0.36, 0.07],
          [0.21 * signX, -0.52, 0.14],
          [0.12 * signX, -1.2, 0.2],
          [0.03 * signX, -1.8, 0.22],
        ],
        radiusTop: 0.036,
        radiusBottom: 0.016,
      },
      {
        id: 'DB',
        label: 'DB (دیستوباکال)',
        points: [
          [-0.2 * signX, 0.36, 0.22],
          [-0.26 * signX, -0.55, 0.29],
          [-0.24 * signX, -1.32, 0.28],
          [-0.14 * signX, -1.88, 0.22],
        ],
        radiusTop: 0.048,
        radiusBottom: 0.02,
      },
      {
        id: 'P',
        label: 'P (پالاتال)',
        points: [
          [0.0, 0.36, -0.22],
          [0.0, -0.55, -0.36],
          [-0.02 * signX, -1.35, -0.44],
          [-0.02 * signX, -2.08, -0.34],
        ],
        radiusTop: 0.068,
        radiusBottom: 0.026,
      },
    ];

    return {
      palmerCode: toothPalmer,
      toothClass: 'molar',
      nameFa: `مولر فک بالا (${num})`,
      isUpper: true,
      crownWidth: 1.24,
      crownDepth: 1.28,
      crownHeight: 1.06,
      cervicalRadius: 0.56,
      pulpChamberCenterY: 0.34,
      pulpChamberRadiusX: 0.3,
      pulpChamberRadiusZ: 0.3,
      pulpChamberHeight: 0.38,
      pulpHorns: [
        [0.24 * signX, 0.68, 0.24],
        [-0.24 * signX, 0.66, 0.24],
        [0.22 * signX, 0.68, -0.22],
        [-0.2 * signX, 0.62, -0.22],
      ],
      cusps: [
        { nameFa: 'کاسپ مزیوباکال (MB)', nameEn: 'MB Cusp', x: 0.3 * signX, z: 0.3, height: 0.32, radius: 0.36 },
        { nameFa: 'کاسپ دیستوباکال (DB)', nameEn: 'DB Cusp', x: -0.3 * signX, z: 0.3, height: 0.3, radius: 0.34 },
        { nameFa: 'کاسپ مزیوپالاتال (MP)', nameEn: 'MP Cusp', x: 0.26 * signX, z: -0.28, height: 0.35, radius: 0.4 },
        { nameFa: 'کاسپ دیستوپالاتال (DP)', nameEn: 'DP Cusp', x: -0.3 * signX, z: -0.28, height: 0.25, radius: 0.31 },
      ],
      roots: [
        {
          id: 'RMB',
          label: 'ریشه مزیوباکال',
          points: [
            [0.22 * signX, 0.02, 0.22],
            [0.25 * signX, -0.58, 0.31],
            [0.14 * signX, -1.32, 0.34],
            [0.01 * signX, -1.96, 0.27],
          ],
          baseRadius: 0.26,
          apexRadius: 0.055,
        },
        {
          id: 'RDB',
          label: 'ریشه دیستوباکال',
          points: [
            [-0.22 * signX, 0.02, 0.22],
            [-0.28 * signX, -0.6, 0.3],
            [-0.26 * signX, -1.36, 0.29],
            [-0.15 * signX, -1.94, 0.23],
          ],
          baseRadius: 0.24,
          apexRadius: 0.05,
        },
        {
          id: 'RP',
          label: 'ریشه پالاتال',
          points: [
            [0, 0.02, -0.22],
            [0, -0.58, -0.37],
            [-0.02 * signX, -1.42, -0.45],
            [-0.02 * signX, -2.14, -0.35],
          ],
          baseRadius: 0.3,
          apexRadius: 0.06,
        },
      ],
      canals: mapCanalsToPaths(customCanals, defaultUpperCanals),
    };
  }

  // Lower Molar: 2 roots (Mesial, Distal) + 3 canals (MB, ML, D)
  const defaultLowerCanals: ToothCanal3DPath[] = [
    {
      id: 'MB',
      label: 'MB (مزیوباکال)',
      points: [
        [0.22 * signX, 0.36, 0.16],
        [0.26 * signX, -0.52, 0.22],
        [0.16 * signX, -1.3, 0.2],
        [0.02 * signX, -1.96, 0.16],
      ],
      radiusTop: 0.05,
      radiusBottom: 0.02,
    },
    {
      id: 'ML',
      label: 'ML (مزیولینگوال)',
      points: [
        [0.22 * signX, 0.36, -0.16],
        [0.25 * signX, -0.52, -0.22],
        [0.15 * signX, -1.3, -0.2],
        [0.02 * signX, -1.94, -0.15],
      ],
      radiusTop: 0.05,
      radiusBottom: 0.02,
    },
    {
      id: 'D',
      label: 'D (دیستال)',
      points: [
        [-0.24 * signX, 0.36, 0.0],
        [-0.28 * signX, -0.55, 0.0],
        [-0.26 * signX, -1.32, 0.0],
        [-0.18 * signX, -2.0, 0.0],
      ],
      radiusTop: 0.068,
      radiusBottom: 0.025,
    },
  ];

  return {
    palmerCode: toothPalmer,
    toothClass: 'molar',
    nameFa: `مولر فک پایین (${num})`,
    isUpper: false,
    crownWidth: 1.32,
    crownDepth: 1.18,
    crownHeight: 1.04,
    cervicalRadius: 0.54,
    pulpChamberCenterY: 0.34,
    pulpChamberRadiusX: 0.32,
    pulpChamberRadiusZ: 0.26,
    pulpChamberHeight: 0.38,
    pulpHorns: [
      [0.26 * signX, 0.66, 0.22],
      [0.26 * signX, 0.68, -0.22],
      [-0.22 * signX, 0.65, 0.2],
      [-0.22 * signX, 0.65, -0.2],
    ],
    cusps: [
      { nameFa: 'کاسپ مزیوباکال (MB)', nameEn: 'MB Cusp', x: 0.32 * signX, z: 0.27, height: 0.3, radius: 0.34 },
      { nameFa: 'کاسپ دیستوباکال (DB)', nameEn: 'DB Cusp', x: -0.05 * signX, z: 0.29, height: 0.29, radius: 0.33 },
      { nameFa: 'کاسپ دیستال (D)', nameEn: 'Distal Cusp', x: -0.36 * signX, z: 0.2, height: 0.24, radius: 0.27 },
      { nameFa: 'کاسپ مزیولینگوال (ML)', nameEn: 'ML Cusp', x: 0.3 * signX, z: -0.27, height: 0.34, radius: 0.35 },
      { nameFa: 'کاسپ دیستولینگوال (DL)', nameEn: 'DL Cusp', x: -0.26 * signX, z: -0.27, height: 0.32, radius: 0.34 },
    ],
    roots: [
      {
        id: 'RM',
        label: 'ریشه مزیال',
        points: [
          [0.24 * signX, 0.02, 0.0],
          [0.28 * signX, -0.6, 0.0],
          [0.16 * signX, -1.35, 0.0],
          [0.02 * signX, -2.02, 0.0],
        ],
        baseRadius: 0.32,
        apexRadius: 0.075,
      },
      {
        id: 'RD',
        label: 'ریشه دیستال',
        points: [
          [-0.26 * signX, 0.02, 0.0],
          [-0.31 * signX, -0.62, 0.0],
          [-0.28 * signX, -1.36, 0.0],
          [-0.19 * signX, -2.05, 0.0],
        ],
        baseRadius: 0.31,
        apexRadius: 0.07,
      },
    ],
    canals: mapCanalsToPaths(customCanals, defaultLowerCanals),
  };
}

function mapCanalsToPaths(
  customCanals: EndoCanalRecord[] | undefined,
  defaults: ToothCanal3DPath[]
): ToothCanal3DPath[] {
  if (!customCanals || customCanals.length === 0) return defaults;
  return customCanals.map((c, idx) => {
    const match =
      defaults.find((d) => d.id.toUpperCase() === c.canalName.trim().toUpperCase()) ||
      defaults[idx % defaults.length];
    const wlScale = c.workingLengthMm ? Math.max(0.72, Math.min(1.22, c.workingLengthMm / 21)) : 1;
    return {
      ...match,
      id: c.canalName || match.id,
      label: `${c.canalName}${c.workingLengthMm ? ` (${c.workingLengthMm} mm)` : ''}`,
      points: match.points.map(([x, y, z], pIdx) =>
        pIdx === 0 ? [x, y, z] : [x, y * wlScale, z]
      ),
    };
  });
}
