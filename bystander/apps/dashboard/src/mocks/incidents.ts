export type DashboardIncident = {
  id: string;
  title: string;
  recordedAt: string;
  durationSec: number;
  location: string;
  uploader: string;
  status: 'uploading' | 'secured' | 'shared' | 'flagged';
  bytes: number;
  provenance: { c2pa: boolean; device: string; signatureHash: string };
};

export type DashboardMember = {
  id: string;
  name: string;
  role: 'admin' | 'reviewer' | 'observer';
  lastActive: string;
};

export const dashboardIncidents: DashboardIncident[] = [
  {
    id: 'i1',
    title: 'Traffic stop — 14th & Mission',
    recordedAt: '2026-04-12T09:14:00-07:00',
    durationSec: 238,
    location: 'San Francisco, CA',
    uploader: 'Maria H.',
    status: 'shared',
    bytes: 48_200_000,
    provenance: { c2pa: true, device: 'iPhone 15 Pro', signatureHash: '0x7af…92c' },
  },
  {
    id: 'i2',
    title: 'Workplace raid — Depot Rd.',
    recordedAt: '2026-04-09T06:41:00-07:00',
    durationSec: 412,
    location: 'Oakland, CA',
    uploader: 'Daniel O.',
    status: 'secured',
    bytes: 82_400_000,
    provenance: { c2pa: true, device: 'iPhone 13', signatureHash: '0x1b2…fe4' },
  },
  {
    id: 'i3',
    title: 'Encounter — Pico Blvd.',
    recordedAt: '2026-04-14T18:02:00-07:00',
    durationSec: 96,
    location: 'Los Angeles, CA',
    uploader: 'Jamal W.',
    status: 'uploading',
    bytes: 12_100_000,
    provenance: { c2pa: false, device: 'iPhone SE', signatureHash: '—' },
  },
  {
    id: 'i4',
    title: 'Courthouse protest',
    recordedAt: '2026-04-02T14:55:00-07:00',
    durationSec: 621,
    location: 'Sacramento, CA',
    uploader: 'Sarah L.',
    status: 'flagged',
    bytes: 144_000_000,
    provenance: { c2pa: true, device: 'iPhone 15', signatureHash: '0x9c0…ab1' },
  },
];

export const dashboardMembers: DashboardMember[] = [
  { id: 'm1', name: 'Alex Rivera',    role: 'admin',    lastActive: '2026-04-14T20:11:00Z' },
  { id: 'm2', name: 'Priya Singh',    role: 'reviewer', lastActive: '2026-04-14T17:03:00Z' },
  { id: 'm3', name: 'Jordan Marks',   role: 'reviewer', lastActive: '2026-04-13T09:42:00Z' },
  { id: 'm4', name: 'Yusuf Khalid',   role: 'observer', lastActive: '2026-04-10T15:30:00Z' },
];
