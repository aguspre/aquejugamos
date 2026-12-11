import type {
  ProposalStatus,
  RecurrenceFrequency,
  RsvpStatus,
  SaleCondition,
  SessionStatus,
  UserGameStatus,
  VotingMode,
} from './domain';

/** Formas de las respuestas JSON de la API (compartidas por la web y la app mobile). */
export interface ApiUserSummary {
  id: string;
  email?: string;
  displayName: string;
  avatarUrl: string | null;
  bggUsername: string | null;
  lastBggSyncAt?: string | null;
  language?: string | null;
  isManaged?: boolean;
}

export interface ApiMechanic {
  id: string;
  bggId: number;
  name: string;
}

export interface ApiGame {
  id: string;
  bggId: number;
  name: string;
  yearPublished: number | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  bestPlayers: number[];
  playingTimeMinutes: number | null;
  weight: number | null;
  bggRating: number | null;
  isExpansion: boolean;
  baseGameBggId: number | null;
  mechanics?: (ApiMechanic | string)[];
}

export interface ApiGroupGame {
  id: string;
  bggId: number;
  name: string;
  yearPublished: number | null;
  imageUrl: string | null;
  thumbnailUrl: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  playingTimeMinutes: number | null;
  weight: number | null;
  bggRating: number | null;
  isExpansion: boolean;
  ownerIds: string[];
}

export interface ApiLibraryItem {
  gameId: string;
  status: UserGameStatus;
  personalRating: number | null;
  notes: string | null;
  language?: string | null;
  nameEs?: string | null;
  forSale?: boolean;
  salePrice?: number | null;
  saleCurrency?: string;
  saleCondition?: SaleCondition | null;
  saleNotes?: string | null;
  updatedAt: string;
  game: ApiGame;
}

export interface ApiGroup {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  gamesCount: number;
  sessionsCount: number;
  playLogsCount: number;
  members: {
    role: 'admin' | 'member';
    joinedAt: string;
    ownedGamesCount: number;
    isManaged?: boolean;
    archived?: boolean;
    user: ApiUserSummary;
  }[];
}

export interface ApiSessionSeriesSummary {
  id: string;
  frequency: RecurrenceFrequency;
  shareToken: string | null;
  isActive: boolean;
}

export interface ApiSessionSeriesHistoryItem {
  id: string;
  title: string;
  scheduledAt: string;
  status: SessionStatus;
  confirmedCount: number;
  acceptedGames: string[];
}

export interface ApiSessionListItem {
  id: string;
  groupId: string | null;
  groupName: string;
  title: string;
  scheduledAt: string;
  location: string | null;
  status: SessionStatus;
  votingMode: VotingMode;
  maxVotesPerUser: number;
  maxProposalsPerUser?: number | null;
  inviteToken: string;
  series?: ApiSessionSeriesSummary | null;
  host: ApiUserSummary;
  canManageSession?: boolean;
  confirmedCount: number;
  proposalsCount: number;
  acceptedProposals?: {
    id: string;
    acceptedAt: string | null;
    game: {
      id: string;
      name: string;
      thumbnailUrl: string | null;
      playingTimeMinutes?: number | null;
    };
    voteCount: number;
    score: number;
  }[];
  topProposal: {
    id: string;
    status?: ProposalStatus;
    game: {
      id: string;
      name: string;
      thumbnailUrl: string | null;
      playingTimeMinutes?: number | null;
    };
    voteCount: number;
    score: number;
  } | null;
  participants: {
    rsvp: RsvpStatus;
    respondedAt: string;
    user: ApiUserSummary;
  }[];
}

export interface ApiSessionProposal {
  id: string;
  note: string | null;
  status: ProposalStatus;
  acceptedAt: string | null;
  acceptedBy: ApiUserSummary | null;
  createdAt: string;
  game: ApiGame;
  proposedBy: ApiUserSummary;
  owners: ApiUserSummary[];
  voteCount: number;
  score: number;
  userVoted: boolean;
  userRank: number | null;
}

export interface ApiSessionDetail {
  id: string;
  groupId: string | null;
  groupName: string;
  title: string;
  scheduledAt: string;
  location: string | null;
  status: SessionStatus;
  votingMode: VotingMode;
  maxVotesPerUser: number;
  maxProposalsPerUser?: number | null;
  inviteToken: string;
  series?: ApiSessionSeriesSummary | null;
  seriesHistory?: ApiSessionSeriesHistoryItem[];
  host: ApiUserSummary;
  canManageSession?: boolean;
  confirmedCount: number;
  userVotesUsed: number;
  votesRemaining: number;
  userProposalsCount?: number;
  proposalsRemaining?: number | null;
  lockedVotesCount?: number;
  lockedRanks?: number[];
  participants: {
    rsvp: RsvpStatus;
    respondedAt: string;
    user: ApiUserSummary;
  }[];
  proposals: ApiSessionProposal[];
}

export interface ApiSessionMetadataPatch {
  id: string;
  title: string;
  scheduledAt: string;
  location: string | null;
  status: SessionStatus;
  maxProposalsPerUser: number | null;
  userProposalsCount?: number;
  proposalsRemaining: number | null;
}

export interface ApiSessionRsvpDelta {
  sessionId: string;
  participant: {
    rsvp: RsvpStatus;
    respondedAt: string;
    user: ApiUserSummary;
  };
  confirmedCount: number;
  proposalOwners: Record<string, ApiUserSummary[]>;
}

export interface ApiProposeGameDelta {
  proposal: ApiSessionProposal;
  quota: {
    maxProposalsPerUser: number | null;
    userProposalsCount?: number;
    proposalsRemaining: number | null;
  };
  addedParticipant?: {
    rsvp: RsvpStatus;
    user: ApiUserSummary;
  };
}

export interface ApiProposalStatusDelta {
  proposalPatch: {
    id: string;
    status: ProposalStatus;
    acceptedAt: string | null;
    acceptedBy: ApiUserSummary | null;
  };
  votes: ApiSessionVotesSnapshot;
}

export interface ApiDeleteProposalDelta {
  removedProposalId: string;
  refundedVotesCount: number;
  quota: {
    maxProposalsPerUser: number | null;
    userProposalsCount: number;
    proposalsRemaining: number | null;
  };
  votes: ApiSessionVotesSnapshot;
}

export interface ApiProposalVoteSummary {
  id: string;
  status: ProposalStatus;
  voteCount: number;
  score: number;
  userVoted: boolean;
  userRank: number | null;
}

export interface ApiSessionVotesSnapshot {
  sessionId: string;
  userVotesUsed: number;
  votesRemaining: number;
  lockedVotesCount: number;
  lockedRanks: number[];
  proposals: ApiProposalVoteSummary[];
}

export interface ApiPoolGame extends ApiGame {
  owners: ApiUserSummary[];
  isProposed: boolean;
  proposalStatus?: ProposalStatus | null;
}

export interface ApiPlayLog {
  id: string;
  sessionId: string | null;
  sessionTitle: string | null;
  groupId: string | null;
  groupName: string | null;
  playedAt: string;
  durationMinutes: number | null;
  notes: string | null;
  createdBy?: ApiUserSummary | null;
  game: {
    id: string;
    bggId: number;
    name: string;
    yearPublished: number | null;
    imageUrl: string | null;
    thumbnailUrl: string | null;
    playingTimeMinutes: number | null;
    weight: number | null;
    bggRating: number | null;
  };
  players: {
    score: number | null;
    isWinner: boolean;
    user: ApiUserSummary;
  }[];
}

export interface ApiGroupStats {
  groupId: string;
  totalPlays: number;
  totalDurationMinutes: number;
  mostPlayedGames: {
    game: {
      id: string;
      bggId: number;
      name: string;
      thumbnailUrl: string | null;
      imageUrl: string | null;
    };
    playCount: number;
    lastPlayedAt: string;
  }[];
  winLeaderboard: {
    user: ApiUserSummary;
    playedCount: number;
    winsCount: number;
    winRate: number;
  }[];
  shelfOfShameTotalCount?: number;
  shelfOfShame: {
    game: {
      id: string;
      bggId: number;
      name: string;
      yearPublished: number | null;
      thumbnailUrl: string | null;
      imageUrl: string | null;
      minPlayers: number | null;
      maxPlayers: number | null;
      playingTimeMinutes: number | null;
      weight: number | null;
      bggRating: number | null;
    };
    owners: ApiUserSummary[];
  }[];
}

export interface GuestScope {
  kind: 'group' | 'session';
  groupId?: string | null;
  sessionId?: string | null;
  groupName: string | null;
  targetSessionId?: string | null;
}

export interface AuthUserResponse extends ApiUserSummary {
  email: string;
  firebaseUid?: string | null;
  /** Teléfono E.164 (+5491112345678). Solo viene en el perfil propio. */
  phone?: string | null;
  /** Opt-in: mostrar el teléfono en el catálogo público de venta. */
  showPhoneOnSale?: boolean;
  lastBggSyncAt: string | null;
  createdAt: string;
  isAdmin?: boolean;
}

export interface BootstrapResponse {
  user: AuthUserResponse;
  isGuest: boolean;
  guestScope: GuestScope | null;
  groups: ApiGroup[];
  sessions: ApiSessionListItem[];
  libraryCount: number;
}

export interface BggSearchResult {
  bggId: number;
  name: string;
  yearPublished: number | null;
  isExpansion: boolean;
  thumbnailUrl: string | null;
  minPlayers: number | null;
  maxPlayers: number | null;
  playingTimeMinutes: number | null;
  inLibraryStatus: UserGameStatus | null;
}
