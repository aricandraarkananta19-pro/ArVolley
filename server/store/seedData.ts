import crypto from 'crypto';
import type {
  Athlete,
  Category,
  Court,
  DisciplinaryEvent,
  DrawRecord,
  Match,
  MatchRulesConfig,
  MatchSet,
  Organization,
  OrganizationMember,
  Referee,
  Team,
  Tournament,
  Venue,
} from '../../src/types/volley.ts';
import {
  applyWinnerProgression,
  computeQualificationPreview,
  generateKnockoutBracket,
  generateRoundRobinPairs,
  runDrawingEngine,
  scheduleFixtures,
} from '../engines/competitionEngine.ts';
import { hashPassword, type DatabaseState, type StoredUser } from './db.ts';

export const DEFAULT_FIVB_BO5_RULES: MatchRulesConfig = {
  matchFormat: 'BEST_OF_5',
  regularSetTarget: 25,
  decidingSetTarget: 15,
  minPointDiff: 2,
  pointRules: {
    win30: 3,
    win31: 3,
    win32: 2,
    loss23: 1,
    loss13: 0,
    loss03: 0,
    win20: 3,
    win21: 2,
    loss12: 1,
    loss02: 0,
  },
  tieBreakOrder: ['MATCH_POINTS', 'MATCHES_WON', 'SET_RATIO', 'POINTS_RATIO', 'HEAD_TO_HEAD'],
};

export const DEFAULT_FIVB_BO3_RULES: MatchRulesConfig = {
  ...DEFAULT_FIVB_BO5_RULES,
  matchFormat: 'BEST_OF_3',
};

function makeValidSets(winnerIsA: boolean, format: 'BEST_OF_5' | 'BEST_OF_3', patternIdx: number): MatchSet[] {
  if (format === 'BEST_OF_3') {
    const patterns: Array<Array<[number, number]>> = [
      [[25, 19], [25, 21]],
      [[25, 22], [21, 25], [15, 11]],
      [[27, 25], [25, 18]],
      [[25, 16], [25, 14]],
      [[22, 25], [25, 20], [16, 14]],
    ];
    const chosen = patterns[patternIdx % patterns.length];
    return chosen.map(([w, l], idx) => ({
      setNumber: idx + 1,
      scoreA: winnerIsA ? w : l,
      scoreB: winnerIsA ? l : w,
    }));
  }

  const patterns: Array<Array<[number, number]>> = [
    [[25, 19], [25, 22], [25, 20]],
    [[25, 21], [23, 25], [25, 18], [25, 22]],
    [[25, 23], [22, 25], [25, 21], [23, 25], [15, 12]],
    [[27, 25], [25, 17], [25, 19]],
    [[21, 25], [25, 20], [25, 19], [25, 23]],
  ];
  const chosen = patterns[patternIdx % patterns.length];
  return chosen.map(([w, l], idx) => ({
    setNumber: idx + 1,
    scoreA: winnerIsA ? w : l,
    scoreB: winnerIsA ? l : w,
  }));
}

export function createInitialSeedState(): DatabaseState {
  const now = new Date().toISOString();
  const today = new Date().toISOString().slice(0, 10);

  // Runtime-generated non-hardcoded secret passwords for seeded users (override admin via ADMIN_BOOTSTRAP_PASSCODE env or register a new user)
  const runtimeSeedSecret = crypto.randomBytes(24).toString('hex');
  const makeUser = (
    id: string,
    name: string,
    email: string,
    phone: string,
    role: StoredUser['role'],
    initials: string
  ): StoredUser => {
    const { hash, salt } = hashPassword(runtimeSeedSecret + id);
    return {
      id,
      name,
      email,
      phone,
      role,
      avatarInitials: initials,
      passwordHash: hash,
      passwordSalt: salt,
      createdAt: now,
    };
  };

  const userOwner = makeUser('usr-owner-01', 'Ari Candra', 'ari@ardev.id', '+62 812-2890-1102', 'ORG_OWNER', 'AC');
  const userAdmin = makeUser('usr-admin-02', 'Rendra Pratama', 'rendra@ardev.id', '+62 813-9012-4410', 'TOURNAMENT_ADMIN', 'RP');
  const userOperator = makeUser('usr-oper-03', 'Dinda Kusuma', 'dinda@ardev.id', '+62 856-4110-8821', 'TOURNAMENT_OPERATOR', 'DK');
  const userScorer = makeUser('usr-score-04', 'Budi Santoso', 'budi.score@ardev.id', '+62 857-7721-3309', 'SCORE_OPERATOR', 'BS');
  const userRef = makeUser('usr-ref-05', 'Hendra Wijaya', 'hendra.ref@pbvsi.id', '+62 811-2900-5511', 'REFEREE', 'HW');
  const userOrg2 = makeUser('usr-org2-06', 'Nadia Maharani', 'nadia@pbvnusantara.id', '+62 812-8801-7720', 'ORG_OWNER', 'NM');

  const org1: Organization = {
    id: 'org-ardev-smg',
    name: 'ARDEV Sports & PBVSI Semarang',
    shortName: 'ARDEV Sports',
    address: 'Jl. Karangrejo Raya No. 18, Gajahmungkur, Kota Semarang',
    phone: '+62 24 8412-9010',
    email: 'kompetisi@ardev.id',
    website: 'https://ardev.id/arvolley',
    description: 'Penyelenggara resmi kejuaraan bola voli regional, nasional, dan liga antar klub di Jawa Tengah.',
    socialMedia: '@ardev.sports',
    ownerId: userOwner.id,
    createdAt: now,
  };

  const org2: Organization = {
    id: 'org-nusantara-jkt',
    name: 'PBV Nusantara Jakarta',
    shortName: 'PBV Nusantara',
    address: 'Kompleks Gelora Bung Karno, Senayan, Jakarta Pusat',
    phone: '+62 21 5734-2100',
    email: 'sekretariat@pbvnusantara.id',
    website: 'https://pbvnusantara.id',
    description: 'Klub dan penyelenggara turnamen terbuka bola voli DKI Jakarta & Jabodetabek.',
    socialMedia: '@pbvnusantara',
    ownerId: userOrg2.id,
    createdAt: now,
  };

  const organizationMembers: OrganizationMember[] = [
    { id: 'mem-1', organizationId: org1.id, userId: userOwner.id, userName: userOwner.name, userEmail: userOwner.email, role: 'ORG_OWNER', joinedAt: now },
    { id: 'mem-2', organizationId: org1.id, userId: userAdmin.id, userName: userAdmin.name, userEmail: userAdmin.email, role: 'TOURNAMENT_ADMIN', joinedAt: now },
    { id: 'mem-3', organizationId: org1.id, userId: userOperator.id, userName: userOperator.name, userEmail: userOperator.email, role: 'TOURNAMENT_OPERATOR', joinedAt: now },
    { id: 'mem-4', organizationId: org1.id, userId: userScorer.id, userName: userScorer.name, userEmail: userScorer.email, role: 'SCORE_OPERATOR', joinedAt: now },
    { id: 'mem-5', organizationId: org1.id, userId: userRef.id, userName: userRef.name, userEmail: userRef.email, role: 'REFEREE', joinedAt: now },
    { id: 'mem-6', organizationId: org2.id, userId: userOwner.id, userName: userOwner.name, userEmail: userOwner.email, role: 'TOURNAMENT_ADMIN', joinedAt: now },
    { id: 'mem-7', organizationId: org2.id, userId: userOrg2.id, userName: userOrg2.name, userEmail: userOrg2.email, role: 'ORG_OWNER', joinedAt: now },
  ];

  // Venues & Courts
  const venues: Venue[] = [
    { id: 'ven-jatidiri', organizationId: org1.id, name: 'GOR Jatidiri Semarang', address: 'Jl. Karangrejo Raya, Gajahmungkur', city: 'Semarang' },
    { id: 'ven-satria', organizationId: org1.id, name: 'GOR Satria Purwokerto', address: 'Jl. Prof. Dr. Suharso, Mangunjaya', city: 'Purwokerto' },
    { id: 'ven-gbk', organizationId: org2.id, name: 'Tennis Indoor & Hall Voli Senayan', address: 'Jl. Pintu Satu Senayan', city: 'Jakarta' },
  ];

  const courts: Court[] = [
    { id: 'crt-1', venueId: 'ven-jatidiri', organizationId: org1.id, name: 'Lapangan 1 (Utama)', surface: 'Taraflex Pro FIVB', available: true, openTime: '08:00', closeTime: '21:00' },
    { id: 'crt-2', venueId: 'ven-jatidiri', organizationId: org1.id, name: 'Lapangan 2 (Timur)', surface: 'Taraflex Pro FIVB', available: true, openTime: '08:00', closeTime: '21:00' },
    { id: 'crt-3', venueId: 'ven-jatidiri', organizationId: org1.id, name: 'Lapangan 3 (Barat)', surface: 'Vinyl Indoor Grade A', available: true, openTime: '08:00', closeTime: '20:00' },
    { id: 'crt-4', venueId: 'ven-satria', organizationId: org1.id, name: 'Lapangan Satria A', surface: 'Vinyl Indoor Grade A', available: true, openTime: '08:00', closeTime: '20:00' },
    { id: 'crt-5', venueId: 'ven-gbk', organizationId: org2.id, name: 'Court Senayan 1', surface: 'Taraflex Olympic', available: true, openTime: '09:00', closeTime: '21:00' },
  ];

  const referees: Referee[] = [
    { id: 'ref-1', organizationId: org1.id, name: 'Hendra Wijaya, S.Pd', phone: '+62 811-2900-5511', certification: 'FIVB', origin: 'Semarang', status: 'ACTIVE' },
    { id: 'ref-2', organizationId: org1.id, name: 'Agus Setiawan', phone: '+62 812-3401-9988', certification: 'Nasional A', origin: 'Surakarta', status: 'ACTIVE' },
    { id: 'ref-3', organizationId: org1.id, name: 'Siti Rahmawati', phone: '+62 813-2287-1204', certification: 'Nasional A', origin: 'Yogyakarta', status: 'ACTIVE' },
    { id: 'ref-4', organizationId: org1.id, name: 'Eko Prasetyo', phone: '+62 856-4091-3344', certification: 'Nasional B', origin: 'Kudus', status: 'ACTIVE' },
    { id: 'ref-5', organizationId: org1.id, name: 'Dwi Kurniawan', phone: '+62 857-2911-0021', certification: 'Nasional B', origin: 'Purwokerto', status: 'ACTIVE' },
    { id: 'ref-6', organizationId: org2.id, name: 'Fajar Ramadhan', phone: '+62 812-9910-4455', certification: 'Nasional A', origin: 'Jakarta', status: 'ACTIVE' },
  ];

  // Tournaments
  const tourn1: Tournament = {
    id: 'trn-porvos-2027',
    organizationId: org1.id,
    name: 'PORVOS CUP 2027',
    slug: 'porvos-cup-2027',
    description: 'Kejuaraan Bola Voli Antar Klub Nasional memperebutkan Piala Bergilir PORVOS & PBVSI Jawa Tengah 2027.',
    organizerName: org1.name,
    location: 'GOR Jatidiri, Semarang',
    startDate: today,
    endDate: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
    registrationDate: new Date(Date.now() - 20 * 86400000).toISOString().slice(0, 10),
    status: 'ONGOING',
    publicEnabled: true,
    createdAt: now,
  };

  const tourn2: Tournament = {
    id: 'trn-kejurda-2027',
    organizationId: org1.id,
    name: 'KEJURDA VOLI JUNIOR JATENG 2027',
    slug: 'kejurda-junior-jateng-2027',
    description: 'Kejuaraan Daerah Bola Voli Kelompok Umur U-18 Putra & Putri se-Jawa Tengah.',
    organizerName: org1.name,
    location: 'GOR Satria, Purwokerto',
    startDate: new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 18 * 86400000).toISOString().slice(0, 10),
    registrationDate: new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10),
    status: 'PREPARATION',
    publicEnabled: true,
    createdAt: now,
  };

  const tourn3: Tournament = {
    id: 'trn-nusantara-2027',
    organizationId: org2.id,
    name: 'NUSANTARA VOLLEYBALL OPEN 2027',
    slug: 'nusantara-volleyball-open-2027',
    description: 'Turnamen terbuka bola voli antar klub dan instansi wilayah DKI Jakarta & sekitarnya.',
    organizerName: org2.name,
    location: 'Hall Voli Senayan, Jakarta',
    startDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 11 * 86400000).toISOString().slice(0, 10),
    registrationDate: new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10),
    status: 'REGISTRATION_OPEN',
    publicEnabled: true,
    createdAt: now,
  };

  // Categories
  const catPutraSenior: Category = {
    id: 'cat-porvos-putra',
    tournamentId: tourn1.id,
    name: 'Putra Senior',
    gender: 'PUTRA',
    ageGroup: 'Senior Open',
    competitionFormat: 'POOL_KNOCKOUT',
    maxTeams: 16,
    poolCount: 4,
    qualificationMode: 'TOP_2',
    qualifiersPerPool: 2,
    bestThirdCount: 0,
    rules: { ...DEFAULT_FIVB_BO5_RULES },
    drawingLocked: true,
    qualificationApproved: false,
    createdAt: now,
  };

  const catPutriSenior: Category = {
    id: 'cat-porvos-putri',
    tournamentId: tourn1.id,
    name: 'Putri Senior',
    gender: 'PUTRI',
    ageGroup: 'Senior Open',
    competitionFormat: 'POOL_KNOCKOUT',
    maxTeams: 8,
    poolCount: 2,
    qualificationMode: 'TOP_2',
    qualifiersPerPool: 2,
    bestThirdCount: 0,
    rules: { ...DEFAULT_FIVB_BO3_RULES },
    drawingLocked: true,
    qualificationApproved: true,
    createdAt: now,
  };

  const catJuniorPutra: Category = {
    id: 'cat-kejurda-u18',
    tournamentId: tourn2.id,
    name: 'Junior Putra U-18',
    gender: 'PUTRA',
    ageGroup: 'U-18',
    competitionFormat: 'POOL_KNOCKOUT',
    maxTeams: 12,
    poolCount: 4,
    qualificationMode: 'TOP_2',
    qualifiersPerPool: 2,
    bestThirdCount: 0,
    rules: { ...DEFAULT_FIVB_BO3_RULES },
    drawingLocked: false,
    qualificationApproved: false,
    createdAt: now,
  };

  const catNusantaraOpen: Category = {
    id: 'cat-nusantara-putra',
    tournamentId: tourn3.id,
    name: 'Putra Terbuka',
    gender: 'PUTRA',
    ageGroup: 'Senior',
    competitionFormat: 'POOL_KNOCKOUT',
    maxTeams: 8,
    poolCount: 2,
    qualificationMode: 'TOP_2',
    qualifiersPerPool: 2,
    bestThirdCount: 0,
    rules: { ...DEFAULT_FIVB_BO5_RULES },
    drawingLocked: false,
    qualificationApproved: false,
    createdAt: now,
  };

  // Teams for PORVOS Putra Senior (16 teams)
  const putraSpecs: Array<[string, string, string, string, string, number | null]> = [
    ['Semarang Bank Jateng', 'BJT', 'Semarang', 'Hadi Kusumo', 'Coach Bambang', 1],
    ['Surabaya Samator VC', 'SMT', 'Surabaya', 'Arief Rahman', 'Coach Sigit', 2],
    ['Jakarta Bhayangkara VC', 'BHY', 'Jakarta', 'Kompol Denny', 'Coach Reidel', 3],
    ['Kudus Sukun Badak', 'KSB', 'Kudus', 'Wahyu Hidayat', 'Coach Ibarsjah', 4],
    ['Yogyakarta Yuso VC', 'YSO', 'Yogyakarta', 'Danang Setyo', 'Coach Endry', 5],
    ['Solo Raya Volley', 'SLR', 'Surakarta', 'Bagus Pratama', 'Coach Joko', 6],
    ['Bandung Tectona', 'TCT', 'Bandung', 'Rizky Maulana', 'Coach Octavian', 7],
    ['Palembang BSB Volley', 'BSB', 'Palembang', 'Faisal Akbar', 'Coach Victor', 8],
    ['Pati Mina Tani VC', 'PMT', 'Pati', 'Slamet Riyadi', 'Coach Agus', null],
    ['Magelang Tidar VC', 'TDR', 'Magelang', 'Taufik Ismail', 'Coach Yanto', null],
    ['Purwokerto Satria', 'STR', 'Purwokerto', 'Andi Wijaya', 'Coach Herman', null],
    ['Tegal Bahari VC', 'BHR', 'Tegal', 'Roni Saputra', 'Coach Dedi', null],
    ['Kendal Kaliwungu VC', 'KDL', 'Kendal', 'Arif Budiman', 'Coach Supri', null],
    ['Salatiga Merbabu', 'MRB', 'Salatiga', 'Bayu Nugroho', 'Coach Eko', null],
    ['Pekalongan Batik VC', 'BTK', 'Pekalongan', 'Ilham Fauzi', 'Coach Suryo', null],
    ['Jepara Kartini Putra', 'JPR', 'Jepara', 'Dimas Aditya', 'Coach Rudi', null],
  ];

  const putraTeams: Team[] = putraSpecs.map(([name, shortName, origin, mgr, coach, seed], idx) => ({
    id: `tm-putra-${String(idx + 1).padStart(2, '0')}`,
    categoryId: catPutraSenior.id,
    tournamentId: tourn1.id,
    name,
    shortName,
    clubOrigin: origin,
    managerName: mgr,
    managerPhone: `+62 812-3000-${1100 + idx}`,
    coachName: coach,
    seedNumber: seed,
    registrationStatus: 'VERIFIED',
    rosterLocked: true,
    createdAt: now,
  }));

  // Teams for PORVOS Putri Senior (8 teams)
  const putriSpecs: Array<[string, string, string, string, string, number | null]> = [
    ['Bandung BJB Tandamata', 'BJB', 'Bandung', 'Ratna Sari', 'Coach Alim', 1],
    ['Gresik Petrokimia', 'PTR', 'Gresik', 'Lestari Putri', 'Coach Ayub', 2],
    ['Jakarta Pertamina Enduro', 'JPE', 'Jakarta', 'Maya Anggraini', 'Coach Eko W', 3],
    ['Semarang Electric VC', 'ELC', 'Semarang', 'Dewi Kartika', 'Coach Chamnan', 4],
    ['Yogyakarta Popsivo', 'PPS', 'Yogyakarta', 'Sari Wulandari', 'Coach Gerardo', null],
    ['Solo Bharata Putri', 'BHR', 'Surakarta', 'Nita Permata', 'Coach Tri', null],
    ['Kudus Vita Volley', 'VTA', 'Kudus', 'Indah Cahyani', 'Coach Sutrisno', null],
    ['Malang Arema Putri', 'ARM', 'Malang', 'Rina Melati', 'Coach Agus M', null],
  ];

  const putriTeams: Team[] = putriSpecs.map(([name, shortName, origin, mgr, coach, seed], idx) => ({
    id: `tm-putri-${String(idx + 1).padStart(2, '0')}`,
    categoryId: catPutriSenior.id,
    tournamentId: tourn1.id,
    name,
    shortName,
    clubOrigin: origin,
    managerName: mgr,
    managerPhone: `+62 813-4000-${2100 + idx}`,
    coachName: coach,
    seedNumber: seed,
    registrationStatus: 'VERIFIED',
    rosterLocked: true,
    createdAt: now,
  }));

  // Teams for KEJURDA Junior U-18 (12 teams ready for Drawing!)
  const juniorNames: Array<[string, string, string, number | null]> = [
    ['PBV Kota Semarang U-18', 'SMG', 'Semarang', 1],
    ['PBV Kab. Kudus U-18', 'KDS', 'Kudus', 2],
    ['PBV Kota Surakarta U-18', 'SKA', 'Surakarta', 3],
    ['PBV Banyumas U-18', 'BMS', 'Purwokerto', 4],
    ['PBV Cilacap U-18', 'CLP', 'Cilacap', null],
    ['PBV Kebumen U-18', 'KBM', 'Kebumen', null],
    ['PBV Magelang U-18', 'MGL', 'Magelang', null],
    ['PBV Boyolali U-18', 'BYL', 'Boyolali', null],
    ['PBV Klaten U-18', 'KLT', 'Klaten', null],
    ['PBV Sragen U-18', 'SRG', 'Sragen', null],
    ['PBV Demak U-18', 'DMK', 'Demak', null],
    ['PBV Rembang U-18', 'RBG', 'Rembang', null],
  ];

  const juniorTeams: Team[] = juniorNames.map(([name, shortName, origin, seed], idx) => ({
    id: `tm-jun-${String(idx + 1).padStart(2, '0')}`,
    categoryId: catJuniorPutra.id,
    tournamentId: tourn2.id,
    name,
    shortName,
    clubOrigin: origin,
    managerName: `Manajer ${origin}`,
    managerPhone: `+62 856-5000-${3100 + idx}`,
    coachName: `Pelatih ${origin}`,
    seedNumber: seed,
    registrationStatus: 'VERIFIED',
    rosterLocked: false,
    createdAt: now,
  }));

  // Teams for Org 2: Nusantara Open (8 teams)
  const nusantaraNames: Array<[string, string, string, number | null]> = [
    ['Nusantara Utama VC', 'NUS', 'Jakarta Pusat', 1],
    ['Bekasi Patriot Volley', 'BKS', 'Bekasi', 2],
    ['Depok Margonda VC', 'DPK', 'Depok', 3],
    ['Tangerang Cisadane', 'TGR', 'Tangerang', 4],
    ['Bogor Pakuan VC', 'BGR', 'Bogor', null],
    ['Jakarta Timur Garuda', 'JKT', 'Jakarta Timur', null],
    ['Cikarang Industri VC', 'CKR', 'Cikarang', null],
    ['Serang Banten VC', 'SRG', 'Serang', null],
  ];

  const nusantaraTeams: Team[] = nusantaraNames.map(([name, shortName, origin, seed], idx) => ({
    id: `tm-nus-${String(idx + 1).padStart(2, '0')}`,
    categoryId: catNusantaraOpen.id,
    tournamentId: tourn3.id,
    name,
    shortName,
    clubOrigin: origin,
    managerName: `Koordinator ${shortName}`,
    managerPhone: `+62 812-9000-${4100 + idx}`,
    coachName: `Coach ${shortName}`,
    seedNumber: seed,
    registrationStatus: idx < 6 ? 'VERIFIED' : 'PENDING',
    rosterLocked: false,
    createdAt: now,
  }));

  const teams = [...putraTeams, ...putriTeams, ...juniorTeams, ...nusantaraTeams];

  // Seed Athletes for first 4 Putra & first 2 Putri teams
  const positions: Athlete['position'][] = ['Setter', 'Outside Hitter', 'Opposite', 'Middle Blocker', 'Libero', 'Outside Hitter'];
  const maleNames = ['Rivan Nurmulki', 'Doni Haryono', 'Farhan Halim', 'Nizar Julfikar', 'Hendra Kurniawan', 'Fahreza Rakha', 'Boy Arnez', 'Agil Angga', 'Dio Zulfikri', 'Malizi Putra', 'Yuda Mardiansyah', 'Hernanda Zulfi'];
  const femaleNames = ['Megawati Hangestri', 'Wilda Siti Nurfadhilah', 'Yolla Yuliana', 'Tisya Amallya', 'Ratrisari Wulandari', 'Mediol Yoku'];

  const athletes: Athlete[] = [];
  putraTeams.slice(0, 4).forEach((team, tIdx) => {
    for (let p = 0; p < 6; p++) {
      athletes.push({
        id: `ath-p-${tIdx}-${p}`,
        teamId: team.id,
        fullName: maleNames[(tIdx * 3 + p) % maleNames.length],
        dateOfBirth: `199${5 + (p % 5)}-0${1 + (p % 9)}-1${2 + p}`,
        gender: 'L',
        jerseyNumber: [1, 4, 7, 10, 12, 15][p],
        position: positions[p],
        isCaptain: p === 0,
        registrationStatus: 'VERIFIED',
      });
    }
  });
  putriTeams.slice(0, 2).forEach((team, tIdx) => {
    for (let p = 0; p < 6; p++) {
      athletes.push({
        id: `ath-w-${tIdx}-${p}`,
        teamId: team.id,
        fullName: femaleNames[(tIdx * 2 + p) % femaleNames.length],
        dateOfBirth: `199${7 + (p % 4)}-0${2 + (p % 7)}-1${1 + p}`,
        gender: 'P',
        jerseyNumber: [2, 5, 8, 11, 14, 17][p],
        position: positions[p],
        isCaptain: p === 0,
        registrationStatus: 'VERIFIED',
      });
    }
  });

  // ---------------------------------------------------------------------------
  // Drawing + Fixtures for PORVOS Putra Senior (16 teams, 4 pools, 24 matches)
  // ---------------------------------------------------------------------------
  const drawPutraId = 'draw-porvos-putra-v1';
  const putraDrawOut = runDrawingEngine({
    categoryId: catPutraSenior.id,
    drawId: drawPutraId,
    teams: putraTeams,
    poolCount: 4,
    method: 'SEEDED',
    randomSeed: 'PORVOS-2027-PUTRA-OFFICIAL',
  });

  const drawPutra: DrawRecord = {
    id: drawPutraId,
    categoryId: catPutraSenior.id,
    version: 1,
    method: 'SEEDED',
    poolCount: 4,
    randomSeed: putraDrawOut.randomSeed,
    locked: true,
    lockedBy: userOwner.name,
    lockedAt: now,
    pools: putraDrawOut.pools,
    createdBy: userOwner.name,
    createdAt: now,
  };

  const putraPairs = generateRoundRobinPairs(putraDrawOut.pools, false);
  const putraSched = scheduleFixtures(putraPairs, {
    tournamentId: tourn1.id,
    categoryId: catPutraSenior.id,
    courts: courts.filter((c) => c.venueId === 'ven-jatidiri'),
    startDate: today,
    startTime: '08:30',
    endTime: '20:30',
    matchDurationMinutes: 75,
    intervalMinutes: 15,
    minRestMinutes: 90,
    breakStart: '12:00',
    breakEnd: '13:00',
    strategy: 'BALANCED_REST',
    startingMatchNumber: 1,
  });

  // Populate realistic results: first 21 Approved, #22 Live, #23-#24 Scheduled (today!)
  const putraMatches: Match[] = putraSched.matches.map((m, idx) => {
    const ref = referees[idx % 4];
    m.refereeId = ref.id;
    m.refereeName = ref.name;

    if (idx < 21) {
      // Seeded teams have slightly higher win probability for realistic standings
      const teamA = putraTeams.find((t) => t.id === m.teamAId);
      const teamB = putraTeams.find((t) => t.id === m.teamBId);
      const seedA = teamA?.seedNumber ?? 20;
      const seedB = teamB?.seedNumber ?? 20;
      const winnerIsA = seedA === seedB ? idx % 2 === 0 : seedA < seedB;
      const sets = makeValidSets(winnerIsA, 'BEST_OF_5', idx);
      const setsWonA = sets.filter((s) => s.scoreA > s.scoreB).length;
      const setsWonB = sets.filter((s) => s.scoreB > s.scoreA).length;
      return {
        ...m,
        status: 'APPROVED',
        sets,
        setsWonA,
        setsWonB,
        winnerId: winnerIsA ? m.teamAId : m.teamBId,
        approvedBy: userAdmin.name,
        approvedAt: now,
      };
    }

    if (idx === 21) {
      // Match #22 is LIVE right now (Set 4 in progress)
      return {
        ...m,
        date: today,
        status: 'LIVE',
        sets: [
          { setNumber: 1, scoreA: 25, scoreB: 22 },
          { setNumber: 2, scoreA: 21, scoreB: 25 },
          { setNumber: 3, scoreA: 25, scoreB: 19 },
          { setNumber: 4, scoreA: 18, scoreB: 16 },
        ],
        setsWonA: 2,
        setsWonB: 1,
        winnerId: null,
      };
    }

    return {
      ...m,
      date: today,
      status: idx === 22 ? 'READY' : 'SCHEDULED',
    };
  });

  // ---------------------------------------------------------------------------
  // Drawing + Fixtures + Knockout Bracket for PORVOS Putri Senior (8 teams, 2 pools)
  // ---------------------------------------------------------------------------
  const drawPutriId = 'draw-porvos-putri-v1';
  const putriDrawOut = runDrawingEngine({
    categoryId: catPutriSenior.id,
    drawId: drawPutriId,
    teams: putriTeams,
    poolCount: 2,
    method: 'SEEDED',
    randomSeed: 'PORVOS-2027-PUTRI-OFFICIAL',
  });

  const drawPutri: DrawRecord = {
    id: drawPutriId,
    categoryId: catPutriSenior.id,
    version: 1,
    method: 'SEEDED',
    poolCount: 2,
    randomSeed: putriDrawOut.randomSeed,
    locked: true,
    lockedBy: userOwner.name,
    lockedAt: now,
    pools: putriDrawOut.pools,
    createdBy: userOwner.name,
    createdAt: now,
  };

  const putriPairs = generateRoundRobinPairs(putriDrawOut.pools, false);
  const putriSched = scheduleFixtures(putriPairs, {
    tournamentId: tourn1.id,
    categoryId: catPutriSenior.id,
    courts: courts.filter((c) => c.venueId === 'ven-jatidiri'),
    startDate: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
    startTime: '09:00',
    endTime: '19:00',
    matchDurationMinutes: 60,
    intervalMinutes: 15,
    minRestMinutes: 60,
    strategy: 'MINIMIZE_DURATION',
    startingMatchNumber: 1,
  });

  const putriPoolMatches: Match[] = putriSched.matches.map((m, idx) => {
    const teamA = putriTeams.find((t) => t.id === m.teamAId);
    const teamB = putriTeams.find((t) => t.id === m.teamBId);
    const seedA = teamA?.seedNumber ?? 20;
    const seedB = teamB?.seedNumber ?? 20;
    const winnerIsA = seedA === seedB ? idx % 2 === 0 : seedA < seedB;
    const sets = makeValidSets(winnerIsA, 'BEST_OF_3', idx);
    const setsWonA = sets.filter((s) => s.scoreA > s.scoreB).length;
    const setsWonB = sets.filter((s) => s.scoreB > s.scoreA).length;
    const ref = referees[(idx + 1) % 4];
    return {
      ...m,
      refereeId: ref.id,
      refereeName: ref.name,
      status: 'APPROVED',
      sets,
      setsWonA,
      setsWonB,
      winnerId: winnerIsA ? m.teamAId : m.teamBId,
      approvedBy: userAdmin.name,
      approvedAt: now,
    };
  });

  // Compute qualification & generate Knockout Bracket (Semi Finals -> Final + 3rd Place)
  const putriQual = computeQualificationPreview({
    category: catPutriSenior,
    pools: putriDrawOut.pools,
    teams: putriTeams,
    matches: putriPoolMatches,
    disciplinaryEvents: [],
  });

  const putriBracketOut = generateKnockoutBracket({
    tournamentId: tourn1.id,
    categoryId: catPutriSenior.id,
    qualifiedTeams: putriQual.qualifiedTeams,
    pairingMode: 'CROSS_POOL',
    includeThirdPlace: true,
    startDate: today,
    startingMatchNumber: 13,
    defaultCourt: courts[0],
  });

  const putriTeamMap = new Map(putriTeams.map((t) => [t.id, t.name]));

  // Approve both Semi-Finals so Final & 3rd Place are populated!
  const sfSlots = putriBracketOut.bracket.slots.filter((s) => s.roundName === 'SEMI_FINAL');
  sfSlots.forEach((slot, idx) => {
    const match = putriBracketOut.matches.find((m) => m.id === slot.matchId);
    if (!match || !match.teamAId || !match.teamBId) return;
    const sets = makeValidSets(true, 'BEST_OF_3', idx + 1);
    match.sets = sets;
    match.setsWonA = sets.filter((s) => s.scoreA > s.scoreB).length;
    match.setsWonB = sets.filter((s) => s.scoreB > s.scoreA).length;
    match.winnerId = match.teamAId;
    match.status = 'APPROVED';
    match.approvedBy = userAdmin.name;
    match.approvedAt = now;
    match.refereeId = referees[idx].id;
    match.refereeName = referees[idx].name;
    applyWinnerProgression(
      putriBracketOut.bracket,
      putriBracketOut.matches,
      slot,
      match.teamAId,
      match.teamBId,
      putriTeamMap
    );
  });

  // Make Final Match LIVE today!
  const finalMatch = putriBracketOut.matches.find((m) => m.stage === 'FINAL');
  if (finalMatch) {
    finalMatch.date = today;
    finalMatch.startTime = '16:30';
    finalMatch.endTime = '18:00';
    finalMatch.status = 'LIVE';
    finalMatch.refereeId = referees[0].id;
    finalMatch.refereeName = referees[0].name;
    finalMatch.sets = [
      { setNumber: 1, scoreA: 25, scoreB: 21 },
      { setNumber: 2, scoreA: 22, scoreB: 25 },
      { setNumber: 3, scoreA: 11, scoreB: 9 },
    ];
    finalMatch.setsWonA = 1;
    finalMatch.setsWonB = 1;
  }

  // Make Third Place Match COMPLETED (awaiting official approval)
  const thirdMatch = putriBracketOut.matches.find((m) => m.stage === 'THIRD_PLACE');
  if (thirdMatch && thirdMatch.teamAId && thirdMatch.teamBId) {
    thirdMatch.date = today;
    thirdMatch.startTime = '14:30';
    thirdMatch.endTime = '16:00';
    thirdMatch.status = 'COMPLETED';
    thirdMatch.refereeId = referees[2].id;
    thirdMatch.refereeName = referees[2].name;
    thirdMatch.sets = [
      { setNumber: 1, scoreA: 25, scoreB: 19 },
      { setNumber: 2, scoreA: 25, scoreB: 23 },
    ];
    thirdMatch.setsWonA = 2;
    thirdMatch.setsWonB = 0;
    thirdMatch.winnerId = thirdMatch.teamAId;
  }

  const allMatches = [...putraMatches, ...putriPoolMatches, ...putriBracketOut.matches];

  // Disciplinary records
  const sampleMatch = putraMatches[3];
  const sampleTeam = putraTeams.find((t) => t.id === sampleMatch.teamAId) ?? putraTeams[0];
  const disciplinaryEvents: DisciplinaryEvent[] = [
    {
      id: 'disc-01',
      tournamentId: tourn1.id,
      categoryId: catPutraSenior.id,
      matchId: sampleMatch.id,
      matchNumber: sampleMatch.matchNumber,
      teamId: sampleTeam.id,
      teamName: sampleTeam.name,
      playerName: 'Doni Haryono (#4)',
      eventType: 'YELLOW_CARD',
      description: 'Peringatan resmi karena penundaan servis berulang di Set 2 poin 18-17.',
      resolved: true,
      resolutionNote: 'Dicatat dalam match sheet resmi wasit 1.',
      recordedBy: referees[0].name,
      createdAt: now,
    },
    {
      id: 'disc-02',
      tournamentId: tourn1.id,
      categoryId: catPutraSenior.id,
      matchId: putraMatches[8].id,
      matchNumber: putraMatches[8].matchNumber,
      teamId: putraTeams[2].id,
      teamName: putraTeams[2].name,
      playerName: 'Official Tim',
      eventType: 'MATCH_INCIDENT',
      description: 'Klarifikasi rotasi posisi libero saat jeda teknis Set 3.',
      resolved: true,
      resolutionNote: 'Diverifikasi sesuai lembar line-up; pertandingan dilanjutkan.',
      recordedBy: userAdmin.name,
      createdAt: now,
    },
  ];

  const auditLogs = [
    {
      id: 'aud-1',
      organizationId: org1.id,
      userId: userOwner.id,
      userName: userOwner.name,
      role: userOwner.role,
      action: 'DRAW_LOCKED',
      entityType: 'Draw',
      entityId: drawPutra.id,
      details: 'Mengunci hasil Drawing Seeded v1 (4 Pool · 16 Tim) kategori Putra Senior PORVOS CUP 2027.',
      createdAt: new Date(Date.now() - 4 * 3600000).toISOString(),
    },
    {
      id: 'aud-2',
      organizationId: org1.id,
      userId: userAdmin.id,
      userName: userAdmin.name,
      role: userAdmin.role,
      action: 'BRACKET_GENERATED',
      entityType: 'Bracket',
      entityId: putriBracketOut.bracket.id,
      details: 'Membuat Knockout Bracket Cross-Pool (Semi Final, Perebutan Juara 3 & Final) Putri Senior.',
      createdAt: new Date(Date.now() - 2 * 3600000).toISOString(),
    },
    {
      id: 'aud-3',
      organizationId: org1.id,
      userId: userAdmin.id,
      userName: userAdmin.name,
      role: userAdmin.role,
      action: 'MATCH_APPROVED',
      entityType: 'Match',
      entityId: putraMatches[20].id,
      details: `Mengesahkan skor resmi Match #${putraMatches[20].matchNumber} dan memperbarui klasemen pool.`,
      createdAt: new Date(Date.now() - 45 * 60000).toISOString(),
    },
    {
      id: 'aud-4',
      organizationId: org1.id,
      userId: userScorer.id,
      userName: userScorer.name,
      role: userScorer.role,
      action: 'MATCH_LIVE',
      entityType: 'Match',
      entityId: finalMatch?.id ?? putraMatches[21].id,
      details: 'Memulai pencatatan skor langsung (Live Score) Final Putri Senior PORVOS CUP 2027.',
      createdAt: new Date(Date.now() - 15 * 60000).toISOString(),
    },
  ];

  const notifications = [
    {
      id: 'ntf-1',
      organizationId: org1.id,
      title: 'Final Putri Senior Sedang Berlangsung',
      message: 'Pertandingan Final Putri Senior PORVOS CUP 2027 memasuki Set ke-3 di Lapangan 1 (Utama).',
      type: 'SCORE' as const,
      read: false,
      createdAt: new Date(Date.now() - 12 * 60000).toISOString(),
    },
    {
      id: 'ntf-2',
      organizationId: org1.id,
      title: 'Hasil Perebutan Juara 3 Menunggu Pengesahan',
      message: 'Skor pertandingan Perebutan Juara 3 Putri Senior telah diinput oleh Score Operator dan menunggu persetujuan Tournament Admin.',
      type: 'QUALIFICATION' as const,
      read: false,
      createdAt: new Date(Date.now() - 30 * 60000).toISOString(),
    },
    {
      id: 'ntf-3',
      organizationId: org1.id,
      title: 'KEJURDA U-18 Siap Drawing',
      message: 'Seluruh 12 tim kategori Junior Putra U-18 telah terverifikasi dan siap dilakukan pengundian pool.',
      type: 'SCHEDULE' as const,
      read: true,
      createdAt: new Date(Date.now() - 3 * 3600000).toISOString(),
    },
  ];

  return {
    users: [userOwner, userAdmin, userOperator, userScorer, userRef, userOrg2],
    sessions: [],
    organizations: [org1, org2],
    organizationMembers,
    tournaments: [tourn1, tourn2, tourn3],
    categories: [catPutraSenior, catPutriSenior, catJuniorPutra, catNusantaraOpen],
    teams,
    athletes,
    draws: [drawPutra, drawPutri],
    venues,
    courts,
    referees,
    matches: allMatches,
    matchResultHistory: [],
    brackets: [putriBracketOut.bracket],
    disciplinaryEvents,
    notifications,
    auditLogs,
  };
}
