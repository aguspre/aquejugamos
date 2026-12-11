export type UserGameStatus = 'owned' | 'wishlist' | 'want_to_play' | 'previously_owned';

export type GroupRole = 'admin' | 'member';

export type SessionStatus = 'planning' | 'voting' | 'locked' | 'completed' | 'cancelled';

export type VotingMode = 'single_choice' | 'multi_vote' | 'ranked_top3';

export type RsvpStatus = 'going' | 'maybe' | 'not_going';

export type ProposalStatus = 'open' | 'accepted';

export type RecurrenceFrequency = 'weekly' | 'biweekly' | 'monthly';

export interface SessionSeriesSummary {
  id: string;
  frequency: RecurrenceFrequency;
  shareToken: string | null;
  isActive: boolean;
}

export interface SessionSeriesHistoryItem {
  id: string;
  title: string;
  scheduledAt: string;
  status: SessionStatus;
  confirmedCount: number;
  acceptedGames: string[];
}

export interface UserSummary {
  id: string;
  displayName: string;
  avatarUrl?: string;
  bggUsername?: string;
  initials: string;
  accentColor: string;
  /** Solo en listas de dueños: idioma de la copia de ese dueño para el juego. */
  language?: string;
  /** Perfil sin cuenta (sin login) administrado dentro de un grupo. */
  isManaged?: boolean;
}

export interface GroupMember {
  user: UserSummary;
  role: GroupRole;
  joinedAt: string;
  /** Miembro sin cuenta (no usa la app). */
  isManaged?: boolean;
  /** Solo miembros sin cuenta: oculto en listas, se conserva en el historial. */
  archived?: boolean;
}

export interface Group {
  id: string;
  name: string;
  inviteCode: string;
  createdBy: string;
  members: GroupMember[];
}

export interface Game {
  id: string;
  bggId: number;
  name: string;
  yearPublished: number;
  imageUrl: string;
  thumbnailUrl: string;
  minPlayers: number;
  maxPlayers: number;
  bestPlayers: number[];
  playingTimeMinutes: number;
  weight: number;
  bggRating: number;
  isExpansion: boolean;
  baseGameBggId?: number;
  mechanics: string[];
}

export interface LibraryGameItem extends Game {
  status: UserGameStatus;
  personalRating?: number;
  notes?: string;
  language?: string;
}

export interface SessionGameItem extends Game {
  owners: UserSummary[];
  isProposed: boolean;
  proposalStatus?: ProposalStatus | null;
}

export interface SessionProposal {
  id: string;
  game: Game;
  owners: UserSummary[];
  proposedBy: UserSummary;
  note?: string;
  status: ProposalStatus;
  acceptedAt?: string;
  acceptedBy?: UserSummary;
  voteCount: number;
  score: number;
  userVoted: boolean;
  userRank?: number;
}

export interface SessionParticipant {
  user: UserSummary;
  rsvp: RsvpStatus;
}

export interface GameSession {
  id: string;
  groupId: string | null;
  groupName: string;
  title: string;
  scheduledAt: string;
  location: string;
  host: UserSummary;
  canManageSession?: boolean;
  status: SessionStatus;
  votingMode: VotingMode;
  maxVotesPerUser: number;
  maxProposalsPerUser?: number | null;
  userProposalsCount?: number;
  proposalsRemaining?: number | null;
  lockedVotesCount?: number;
  lockedRanks?: number[];
  inviteToken: string;
  series?: SessionSeriesSummary | null;
  seriesHistory?: SessionSeriesHistoryItem[];
  isDetailLoaded?: boolean;
  detailLoadedAt?: number;
  participants: SessionParticipant[];
  proposals: SessionProposal[];
}

export interface PlayLogPlayer {
  user: UserSummary;
  score?: number;
  isWinner: boolean;
}

export interface PlayLog {
  id: string;
  sessionId?: string;
  sessionTitle?: string;
  groupId: string | null;
  createdById?: string;
  game: Game;
  playedAt: string;
  durationMinutes: number;
  notes?: string;
  players: PlayLogPlayer[];
}

export type WeightTier = 'light' | 'medium' | 'heavy';

export interface GameFilterState {
  query: string;
  exactPlayers: number | null; // 5 represents "5+"
  maxPlayingTime: number | null;
  weightTier: WeightTier | null;
  mechanics: string[];
  includeExpansions: boolean;
}
