export type PostVisibility = 'public' | 'private';

export type PostSlideType = 'map' | 'photo';

export interface PostRunSummary {
  distance: number;
  duration: number;
  pace?: number;
  mode?: string;
  title?: string;
  partnerName?: string | null;
}

export interface PostSlide {
  id: string;
  type: PostSlideType;
  imageUrl: string;
  label?: string;
  runSummary?: PostRunSummary;
}

export interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  authorPhotoUrl: string;
  authorCountry?: string;
  visibility: PostVisibility;
  caption: string;
  location?: string;
  slides: PostSlide[];
  allowedViewerIds: string[];
  likeCount: number;
  commentCount: number;
  hasMapSlide: boolean;
  runSummary: PostRunSummary | null;
  createdAt: number;
  updatedAt?: number;
}

export interface PostLike {
  userId: string;
  userName: string;
  userPhotoUrl: string;
  createdAt: number;
}

export interface PostComment {
  id: string;
  postId: string;
  postAuthorId: string;
  authorId: string;
  authorName: string;
  authorPhotoUrl: string;
  text: string;
  isPrivate: boolean;
  createdAt: number;
}
