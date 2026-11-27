export type MockContact = {
  id: string;
  name: string;
  relation: string;
  avatarSeed: string;
};

export type MockIncident = {
  id: string;
  title: string;
  recordedAt: string;
  durationSec: number;
  location: string;
  uploadStatus: 'uploading' | 'secured' | 'shared';
  bytesUploaded: number;
  bytesTotal: number;
};

export const mockContacts: MockContact[] = [
  { id: 'c1', name: 'Maria Hernandez',    relation: 'Sister',      avatarSeed: 'maria' },
  { id: 'c2', name: 'Rev. Daniel Ortiz',  relation: 'Pastor',      avatarSeed: 'daniel' },
  { id: 'c3', name: 'Atty. Sarah Lin',    relation: 'Attorney',    avatarSeed: 'sarah' },
  { id: 'c4', name: 'Jamal Washington',   relation: 'Neighbor',    avatarSeed: 'jamal' },
];

export const mockIncidents: MockIncident[] = [
  {
    id: 'i1',
    title: 'Traffic stop — 14th & Mission',
    recordedAt: '2026-04-12T09:14:00-07:00',
    durationSec: 238,
    location: 'San Francisco, CA',
    uploadStatus: 'shared',
    bytesUploaded: 48_200_000,
    bytesTotal: 48_200_000,
  },
  {
    id: 'i2',
    title: 'Workplace raid — Depot Rd.',
    recordedAt: '2026-04-09T06:41:00-07:00',
    durationSec: 412,
    location: 'Oakland, CA',
    uploadStatus: 'secured',
    bytesUploaded: 82_400_000,
    bytesTotal: 82_400_000,
  },
  {
    id: 'i3',
    title: 'Encounter — Pico Blvd.',
    recordedAt: '2026-04-14T18:02:00-07:00',
    durationSec: 96,
    location: 'Los Angeles, CA',
    uploadStatus: 'uploading',
    bytesUploaded: 12_100_000,
    bytesTotal: 32_500_000,
  },
];

export const mockOrg = {
  name: 'Pacific Legal Aid',
  memberCount: 18,
  activeIncidents: 4,
  coverageArea: 'California',
};
