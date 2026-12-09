import type { NominationHostShareRule } from "./nomination-fee";

export interface CompetitionStage {
  id: string;
  order: number;
  name: string;
  description: string | null;
  startDate: string | null;
  endDate: string | null;
  submissionStartDate: string | null;
  submissionEndDate: string | null;
  votingStartDate: string | null;
  votingEndDate: string | null;
  eliminationCount: number;
  isFinale: boolean;
}

export interface Competition {
  id: number;
  title: string;
  description: string | null;
  category: string;
  coverImage: string | null;
  coverVideo: string | null;
  headerVideo?: string | null;
  titleLogo?: string | null;
  /** Optional public URL slug that overrides the title-derived slug. */
  slug?: string | null;
  partnerReferralCode?: string | null;
  partnerReferralName?: string | null;
  /** Optional looping video used on the competition card instead of the cover image. */
  cardVideo?: string | null;
  /** Extra marketing URL slugs that redirect to the canonical competition URL. */
  slugAliases?: string[] | null;
  promoVideos?: string[] | null;
  status: string;
  voteCost: number;
  nominationFee?: number | null;
  nominationHostShareRule?: NominationHostShareRule | null;
  maxVotesPerDay: number;
  maxImagesPerContestant: number | null;
  maxVideosPerContestant: number | null;
  startDate: string | null;
  endDate: string | null;
  startDateTbd: boolean;
  endDateTbd: boolean;
  votingStartDate: string | null;
  votingEndDate: string | null;
  expectedContestants: number | null;
  onlineVoteWeight: number;
  inPersonOnly: boolean;
  vimeoFolderUrl: string | null;
  chronicBrandsPromotionEnabled: boolean;
  chronicBrandsPromotionUrl?: string | null;
  contestantDivisions?: string[] | null;
  stages?: CompetitionStage[];
  isFeatured?: boolean;
  themeColor?: string | null;
  contestantImageCropPositions?: Record<string, Record<string, { x: number; y: number; zoom?: number }>>;
  createdAt: string | null;
  createdBy: string | null;
}

export interface TalentProfile {
  id: number;
  userId: string;
  displayName: string;
  stageName: string | null;
  email?: string | null;
  showEmail?: boolean;
  /** Private contact, merged in only for the owner's own profile response and host/admin views. */
  phone?: string | null;
  smsOptIn?: boolean;
  bio: string | null;
  category: string | null;
  location: string | null;
  imageUrls: string[];
  imageBackupUrls?: string[];
  imageCropPositions?: Array<{ x: number; y: number; zoom?: number }>;
  videoUrls: string[];
  competitionVideoUris?: Record<string, string>;
  socialLinks: string | null;
  profileColor?: string | null;
  profileBgImage?: string | null;
  nonprofitDeclaration?: {
    organizationName?: string | null;
    [key: string]: unknown;
  } | null;
  role: string;
}

export interface SiteLivery {
  imageKey: string;
  label: string;
  imageUrl: string | null;
  defaultUrl: string;
  mediaType?: "image" | "video";
  textContent?: string | null;
  defaultText?: string | null;
  itemType?: "media" | "text" | "gallery";
  galleryTitle?: string;
  galleryCaption?: string | null;
  organizationName?: string | null;
  createdAt?: string;
}
