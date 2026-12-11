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

export type SaleCondition = 'new_sealed' | 'like_new' | 'good' | 'fair';

export interface LibraryGameItem extends Game {
  status: UserGameStatus;
  personalRating?: number;
  notes?: string;
  language?: string;
  /** Nombre en español de la copia (lo carga el dueño para la venta). */
  nameEs?: string | null;
  /** Catálogo de venta */
  forSale?: boolean;
  salePrice?: number | null;
  saleCurrency?: string;
  saleCondition?: SaleCondition | null;
  saleNotes?: string | null;
}

/** Datos básicos de un juego del catálogo BGG (wishlist / páginas públicas). */
export interface CatalogGameSummary {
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
}

/** 1 = la quiero ya, 2 = me gustaría, 3 = algún día */
export type WishlistPriority = 1 | 2 | 3;

export interface WishlistItem {
  id: string;
  title: string;
  imageUrl: string | null;
  storeUrl: string | null;
  storeName: string | null;
  price: number | null;
  currency: string;
  priority: WishlistPriority;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  alreadyOwned: boolean;
  game: CatalogGameSummary | null;
}

export interface StoreLinkPreview {
  url: string;
  title: string | null;
  imageUrl: string | null;
  price: number | null;
  currency: string | null;
  storeName: string | null;
}

export interface PublicOwner {
  displayName: string;
  avatarUrl: string | null;
}

/** Contacto del dueño del catálogo (solo si activó mostrar su teléfono). */
export interface PublicSaleContact {
  /** Número en formato wa.me: solo dígitos, con código de país. */
  whatsapp: string;
}

export interface PublicSaleItem {
  price: number | null;
  currency: string;
  condition: SaleCondition | null;
  notes: string | null;
  listedAt: string | null;
  language: string | null;
  nameEs: string | null;
  game: CatalogGameSummary;
}

export interface PublicWishlistItem {
  id: string;
  title: string;
  imageUrl: string | null;
  storeUrl: string | null;
  storeName: string | null;
  price: number | null;
  currency: string;
  priority: WishlistPriority;
  game: CatalogGameSummary | null;
}

export type ShareKind = 'sale' | 'wishlist';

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
