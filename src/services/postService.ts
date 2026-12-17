import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
  type DocumentReference,
} from 'firebase/firestore';
import { auth, db } from '@/src/firebase/config';
import { handleFirestoreError, OperationType } from '@/src/firebase/firestoreErrors';
import { encodeCanvasWithinBudget } from '@/src/utils/cameraCapture';
import { buildMergedPostViewerIds } from '@/src/utils/followLogic';
import type {
  PostComment,
  PostLike,
  PostRunSummary,
  PostSlide,
  PostVisibility,
  SocialPost,
} from '@/src/types/post';

const MAX_SLIDES_PER_POST = 5;
const MAX_TOTAL_IMAGE_BUDGET = 700_000;
const MAX_SINGLE_SLIDE_BUDGET = 240_000;
const MAX_ALLOWED_VIEWERS = 250;
const MAX_BATCH_OPS = 450;

/**
 * Returns the currently verified Firebase Auth UID or throws if unauthenticated.
 */
function requireAuthenticatedUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('You must be signed in to perform this action.');
  }
  return uid;
}

/**
 * Generates a reverse-chronological Firestore document ID matching `^[a-zA-Z0-9_-]+$`.
 * Because Firestore orders single-field `where()` queries by ascending `__name__`,
 * inverting the timestamp ensures newly published posts ALWAYS appear at the top
 * of every subscriber's real-time query window without requiring composite indexes.
 */
function generateChronologicalPostId(nowMs: number): string {
  const inverted = String(Math.max(0, 9_999_999_999_999 - nowMs)).padStart(13, '0');
  const randomSuffix = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `${inverted}_${randomSuffix}`;
}

/**
 * Strictly checks whether the currently signed-in Firebase user owns a post.
 */
export function isPostAuthor(post: Pick<SocialPost, 'authorId'> | null | undefined, uid?: string | null): boolean {
  const activeUid = auth.currentUser?.uid || '';
  if (!activeUid || !post?.authorId) return false;
  if (uid && uid !== activeUid) return false;
  return post.authorId === activeUid;
}

/**
 * Fetches the author's currently active/confirmed crewmate UIDs from:
 * - users/{uid} (crewmateIds / crewmates)
 * - users/{uid}/crewmates (excluding unlinked/removed records)
 * - connections (excluding unlinked/removed records)
 * Always places the author's own UID at index 0.
 */
export async function fetchCrewmateIds(uid: string): Promise<string[]> {
  const allowedCrewmates = new Set<string>([uid]);
  const allowedFollowers = new Set<string>();
  const unlinkedIds = new Set<string>();

  try {
    const [userSnap, crewmatesSnap, connectionsSnap, followersSnap] = await Promise.allSettled([
      getDoc(doc(db, 'users', uid)),
      getDocs(query(collection(db, 'users', uid, 'crewmates'), limit(200))),
      getDocs(query(collection(db, 'connections'), where('users', 'array-contains', uid), limit(200))),
      getDocs(query(collection(db, 'users', uid, 'followers'), limit(200))),
    ]);

    // First collect explicitly unlinked connections so stale records never leak access
    if (connectionsSnap.status === 'fulfilled') {
      connectionsSnap.value.forEach((d) => {
        const data = d.data() as any;
        const status = typeof data.status === 'string' ? data.status.toLowerCase() : 'connected';
        if (status === 'unlinked' || status === 'removed' || status === 'declined') {
          if (Array.isArray(data.users)) {
            data.users.forEach((id: unknown) => {
              if (typeof id === 'string' && id.trim() && id.trim() !== uid) {
                unlinkedIds.add(id.trim());
              }
            });
          }
          return;
        }
        if (Array.isArray(data.users)) {
          data.users.forEach((id: unknown) => {
            if (typeof id === 'string' && id.trim()) allowedCrewmates.add(id.trim());
          });
        }
      });
    }

    if (userSnap.status === 'fulfilled' && userSnap.value.exists()) {
      const data = userSnap.value.data() as any;
      if (Array.isArray(data.crewmateIds)) {
        data.crewmateIds.forEach((id: unknown) => {
          if (typeof id === 'string' && id.trim()) {
            allowedCrewmates.add(id.trim());
            unlinkedIds.delete(id.trim());
          }
        });
      }
      if (Array.isArray(data.crewmates)) {
        data.crewmates.forEach((id: unknown) => {
          if (typeof id === 'string' && id.trim()) {
            allowedCrewmates.add(id.trim());
            unlinkedIds.delete(id.trim());
          }
        });
      }
    }

    if (crewmatesSnap.status === 'fulfilled') {
      crewmatesSnap.value.forEach((d) => {
        const data = d.data() as any;
        const status = typeof data.status === 'string' ? data.status.toLowerCase() : 'active';
        if (status === 'unlinked' || status === 'removed') return;
        const candidate = typeof data.userId === 'string' && data.userId ? data.userId : d.id;
        if (candidate && !unlinkedIds.has(candidate)) {
          allowedCrewmates.add(candidate);
        }
      });
    }

    // Remove any explicitly unlinked partner unless re-confirmed on the user doc
    unlinkedIds.forEach((id) => {
      if (id !== uid) allowedCrewmates.delete(id);
    });

    // Include approved followers so followers can view follower-only / private-account posts
    if (followersSnap.status === 'fulfilled') {
      followersSnap.value.forEach((d) => {
        const data = d.data() as any;
        const status = typeof data.status === 'string' ? data.status.toLowerCase() : 'active';
        if (status !== 'active') return;
        const followerId = typeof data.userId === 'string' && data.userId ? data.userId : d.id;
        if (followerId && followerId !== uid) {
          allowedFollowers.add(followerId);
        }
      });
    }
  } catch (err) {
    console.warn('Notice collecting post audience IDs:', err);
  }

  return buildMergedPostViewerIds(uid, allowedCrewmates, allowedFollowers, MAX_ALLOWED_VIEWERS);
}

/**
 * Keeps the author's existing private (followers & crewmates) posts synchronized whenever
 * a crewmate or follower is added or removed.
 */
export async function syncAuthorPrivatePostViewers(authorUid: string): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== authorUid) return;

  try {
    const [freshAllowedIds, ownPostsSnap] = await Promise.all([
      fetchCrewmateIds(currentUid),
      getDocs(query(collection(db, 'posts'), where('authorId', '==', currentUid), limit(40))),
    ]);

    const privateDocs = ownPostsSnap.docs.filter((d) => (d.data() as any)?.visibility === 'private');
    if (privateDocs.length === 0) return;

    const freshSorted = [...freshAllowedIds].sort().join(',');
    const batch = writeBatch(db);
    let updates = 0;

    privateDocs.forEach((d) => {
      const existingAllowed = Array.isArray((d.data() as any)?.allowedViewerIds)
        ? [...(d.data() as any).allowedViewerIds].sort().join(',')
        : '';
      if (existingAllowed !== freshSorted) {
        batch.update(d.ref, {
          allowedViewerIds: freshAllowedIds,
          updatedAt: Date.now(),
        });
        updates++;
      }
    });

    if (updates > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('Notice syncing private post audience:', err);
  }
}

/**
 * When a user turns on Private Account mode, updates their existing public posts to
 * follower/crewmate-only visibility (`private`) with up-to-date `allowedViewerIds` so
 * strangers immediately lose access.
 */
export async function syncAccountPrivacyPosts(authorUid: string, isPrivateAccount: boolean): Promise<void> {
  const currentUid = auth.currentUser?.uid;
  if (!currentUid || currentUid !== authorUid) return;
  if (!isPrivateAccount) {
    await syncAuthorPrivatePostViewers(authorUid);
    return;
  }

  try {
    const [freshAllowedIds, ownPostsSnap] = await Promise.all([
      fetchCrewmateIds(currentUid),
      getDocs(query(collection(db, 'posts'), where('authorId', '==', currentUid), limit(60))),
    ]);
    if (ownPostsSnap.empty) return;

    const batch = writeBatch(db);
    let updates = 0;
    const now = Date.now();
    ownPostsSnap.docs.forEach((d) => {
      const data = d.data() as any;
      if (data?.visibility === 'public') {
        batch.update(d.ref, {
          visibility: 'private',
          allowedViewerIds: freshAllowedIds,
          updatedAt: now,
        });
        updates++;
      }
    });

    if (updates > 0) {
      await batch.commit();
    }
  } catch (err) {
    console.warn('Notice updating posts for account privacy change:', err);
  }
}

/**
 * Ensures any image data URL fits within the per-slide byte budget so multi-slide posts
 * remain well below Firestore's 1 MiB document size ceiling.
 */
export async function fitSlideImageToBudget(
  dataUrl: string,
  maxLength: number
): Promise<string> {
  if (!dataUrl || dataUrl.length <= maxLength) {
    return dataUrl;
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxDim = maxLength < 160_000 ? 960 : 1120;
        let width = img.naturalWidth || img.width || 1080;
        let height = img.naturalHeight || img.height || 1080;

        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, width);
        canvas.height = Math.max(1, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

        const encoded = encodeCanvasWithinBudget(canvas, 0.84, maxLength);
        resolve(encoded);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

function normalizePostDoc(id: string, data: any): SocialPost {
  const slides: PostSlide[] = Array.isArray(data.slides)
    ? data.slides
        .filter((s: any) => s && typeof s.imageUrl === 'string' && s.imageUrl.length > 0)
        .map((s: any, idx: number) => ({
          id: typeof s.id === 'string' && s.id ? s.id : `slide_${idx}`,
          type: s.type === 'map' ? 'map' : 'photo',
          imageUrl: s.imageUrl,
          label: typeof s.label === 'string' ? s.label : undefined,
          runSummary: s.runSummary && typeof s.runSummary === 'object' ? s.runSummary : undefined,
        }))
    : [];

  return {
    id,
    authorId: typeof data.authorId === 'string' ? data.authorId : '',
    authorName: typeof data.authorName === 'string' && data.authorName.trim() ? data.authorName : 'Athlete',
    authorPhotoUrl: typeof data.authorPhotoUrl === 'string' ? data.authorPhotoUrl : '',
    authorCountry: typeof data.authorCountry === 'string' ? data.authorCountry : undefined,
    visibility: data.visibility === 'private' ? 'private' : 'public',
    caption: typeof data.caption === 'string' ? data.caption : '',
    location: typeof data.location === 'string' ? data.location : '',
    slides,
    allowedViewerIds: Array.isArray(data.allowedViewerIds) ? data.allowedViewerIds : [],
    likeCount: typeof data.likeCount === 'number' && data.likeCount >= 0 ? data.likeCount : 0,
    commentCount: typeof data.commentCount === 'number' && data.commentCount >= 0 ? data.commentCount : 0,
    hasMapSlide: Boolean(data.hasMapSlide || slides.some((s) => s.type === 'map')),
    runSummary: data.runSummary && typeof data.runSummary === 'object' ? data.runSummary : null,
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : Date.now(),
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : undefined,
  };
}

export interface CreatePostInput {
  authorId: string;
  authorName: string;
  authorPhotoUrl: string;
  authorCountry?: string;
  visibility: PostVisibility;
  caption: string;
  location?: string;
  slides: PostSlide[];
  runSummary?: PostRunSummary | null;
}

export async function createSocialPost(input: CreatePostInput): Promise<SocialPost> {
  // Always bind authorId to the verified authenticated user (prevents spoofing)
  const verifiedUid = requireAuthenticatedUid();
  if (input.authorId && input.authorId !== verifiedUid) {
    throw new Error('You can only publish posts from your own signed-in account.');
  }

  const trimmedSlides = input.slides.slice(0, MAX_SLIDES_PER_POST);
  if (trimmedSlides.length === 0) {
    throw new Error('Add at least one run map or photo slide before posting.');
  }

  const perSlideBudget = Math.min(
    MAX_SINGLE_SLIDE_BUDGET,
    Math.floor(MAX_TOTAL_IMAGE_BUDGET / trimmedSlides.length)
  );

  const optimizedSlides: PostSlide[] = await Promise.all(
    trimmedSlides.map(async (slide, idx) => {
      const fittedUrl = await fitSlideImageToBudget(slide.imageUrl, perSlideBudget);
      const cleanSlide: PostSlide = {
        id: slide.id || `slide_${idx}_${Date.now()}`,
        type: slide.type === 'map' ? 'map' : 'photo',
        imageUrl: fittedUrl,
      };
      if (slide.label) {
        cleanSlide.label = slide.label.slice(0, 60);
      }
      if (slide.runSummary) {
        cleanSlide.runSummary = {
          distance: Number(slide.runSummary.distance) || 0,
          duration: Number(slide.runSummary.duration) || 0,
          ...(typeof slide.runSummary.pace === 'number' && isFinite(slide.runSummary.pace)
            ? { pace: slide.runSummary.pace }
            : {}),
          ...(slide.runSummary.mode ? { mode: String(slide.runSummary.mode).slice(0, 24) } : {}),
          ...(slide.runSummary.title ? { title: String(slide.runSummary.title).slice(0, 80) } : {}),
          ...(slide.runSummary.partnerName
            ? { partnerName: String(slide.runSummary.partnerName).slice(0, 80) }
            : {}),
        };
      }
      return cleanSlide;
    })
  );

  const allowedViewerIds = await fetchCrewmateIds(verifiedUid);
  const now = Date.now();
  const postId = generateChronologicalPostId(now);
  const postRef = doc(db, 'posts', postId);

  const firstMapSlide = optimizedSlides.find((s) => s.type === 'map');
  const resolvedRunSummary = input.runSummary || firstMapSlide?.runSummary || null;

  const payload = {
    authorId: verifiedUid,
    authorName: (input.authorName || 'Athlete').trim().slice(0, 100),
    authorPhotoUrl: (input.authorPhotoUrl || '').slice(0, 195_000),
    authorCountry: (input.authorCountry || '').slice(0, 10),
    visibility: input.visibility,
    caption: (input.caption || '').trim().slice(0, 1000),
    location: (input.location || '').trim().slice(0, 120),
    slides: optimizedSlides,
    allowedViewerIds,
    likeCount: 0,
    commentCount: 0,
    hasMapSlide: optimizedSlides.some((s) => s.type === 'map'),
    runSummary: resolvedRunSummary,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(postRef, payload);
    return normalizePostDoc(postRef.id, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${postRef.id}`);
    throw err;
  }
}

/**
 * Instagram-style real-time feed propagation combining:
 * 1. Public posts (propagated live to every signed-in athlete)
 * 2. Author's own posts (both public & private crewmate posts)
 * 3. Private crewmate posts where the current user is in `allowedViewerIds`
 *
 * Uses reverse-chronological doc IDs so single-field `where()` queries always fetch
 * the newest posts first without requiring composite indexes, and drops deleted or
 * revoked posts instantaneously across all active viewers.
 */
export function subscribeToFeedPosts(
  uid: string,
  onUpdate: (posts: SocialPost[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const publicMap = new Map<string, SocialPost>();
  const ownMap = new Map<string, SocialPost>();
  const crewMap = new Map<string, SocialPost>();

  const emit = () => {
    const merged = new Map<string, SocialPost>();

    const upsertLatest = (post: SocialPost) => {
      if (!post.authorId || post.slides.length === 0) return;
      // Defensive visibility check: never display a private post if viewer isn't author or allowed
      if (
        post.visibility === 'private' &&
        post.authorId !== uid &&
        !post.allowedViewerIds.includes(uid)
      ) {
        return;
      }
      const prev = merged.get(post.id);
      if (!prev || (post.updatedAt || post.createdAt) >= (prev.updatedAt || prev.createdAt)) {
        merged.set(post.id, post);
      }
    };

    publicMap.forEach(upsertLatest);
    crewMap.forEach(upsertLatest);
    ownMap.forEach(upsertLatest);

    const sorted = Array.from(merged.values()).sort((a, b) => b.createdAt - a.createdAt);
    onUpdate(sorted);
  };

  const postsCol = collection(db, 'posts');

  const unsubPublic = onSnapshot(
    query(postsCol, where('visibility', '==', 'public'), limit(60)),
    (snap) => {
      publicMap.clear();
      snap.forEach((d) => {
        const post = normalizePostDoc(d.id, d.data());
        if (post.slides.length > 0 && post.visibility === 'public') {
          publicMap.set(d.id, post);
        }
      });
      emit();
    },
    (err) => {
      console.warn('Public posts listener notice:', err);
      onError?.(err);
    }
  );

  const unsubOwn = onSnapshot(
    query(postsCol, where('authorId', '==', uid), limit(50)),
    (snap) => {
      ownMap.clear();
      snap.forEach((d) => {
        const post = normalizePostDoc(d.id, d.data());
        if (post.slides.length > 0) ownMap.set(d.id, post);
      });
      emit();
    },
    (err) => {
      console.warn('Own posts listener notice:', err);
      onError?.(err);
    }
  );

  const unsubCrew = onSnapshot(
    query(postsCol, where('allowedViewerIds', 'array-contains', uid), limit(60)),
    (snap) => {
      crewMap.clear();
      snap.forEach((d) => {
        const post = normalizePostDoc(d.id, d.data());
        if (post.slides.length > 0) crewMap.set(d.id, post);
      });
      emit();
    },
    (err) => {
      console.warn('Crewmate private posts listener notice:', err);
      onError?.(err);
    }
  );

  return () => {
    unsubPublic();
    unsubOwn();
    unsubCrew();
  };
}

export function subscribeToUserOwnPosts(
  authorUid: string,
  onUpdate: (posts: SocialPost[]) => void,
  onError?: (err: unknown) => void
): () => void {
  if (!authorUid) {
    onUpdate([]);
    return () => {};
  }
  return onSnapshot(
    query(collection(db, 'posts'), where('authorId', '==', authorUid), limit(100)),
    (snap) => {
      const list: SocialPost[] = [];
      snap.forEach((d) => {
        const post = normalizePostDoc(d.id, d.data());
        if (post.slides.length > 0) {
          list.push(post);
        }
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => {
      console.warn('User own posts listener notice:', err);
      onError?.(err);
    }
  );
}

export function subscribeToPostLikes(
  postId: string,
  onUpdate: (likes: PostLike[]) => void
): () => void {
  const likesRef = collection(db, 'posts', postId, 'likes');
  return onSnapshot(
    query(likesRef, limit(100)),
    (snap) => {
      const list: PostLike[] = [];
      snap.forEach((d) => {
        const data = d.data() as any;
        list.push({
          userId: data.userId || d.id,
          userName: data.userName || 'Athlete',
          userPhotoUrl: data.userPhotoUrl || '',
          createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
        });
      });
      list.sort((a, b) => b.createdAt - a.createdAt);
      onUpdate(list);
    },
    (err) => {
      console.warn(`Post likes listener notice (${postId}):`, err);
    }
  );
}

/**
 * Atomically adds or removes the authenticated user's like document and updates likeCount in one batch.
 */
export async function togglePostLike(
  postId: string,
  user: { uid: string; name: string; photoUrl: string },
  shouldLike: boolean
): Promise<void> {
  const verifiedUid = requireAuthenticatedUid();
  const postRef = doc(db, 'posts', postId);
  const likeRef = doc(db, 'posts', postId, 'likes', verifiedUid);

  const existingSnap = await getDoc(likeRef);
  const currentlyExists = existingSnap.exists();

  if (shouldLike && currentlyExists) return;
  if (!shouldLike && !currentlyExists) return;

  const batch = writeBatch(db);
  if (shouldLike) {
    batch.set(likeRef, {
      userId: verifiedUid,
      userName: (user.name || 'Athlete').trim().slice(0, 100),
      userPhotoUrl: (user.photoUrl || '').slice(0, 195_000),
      createdAt: Date.now(),
    });
    batch.update(postRef, { likeCount: increment(1) });
  } else {
    batch.delete(likeRef);
    batch.update(postRef, { likeCount: increment(-1) });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `posts/${postId}/likes/${verifiedUid}`);
    throw err;
  }
}

/**
 * Subscribes to visible comments on a post:
 * - Post author sees ALL public and private comments on their post.
 * - Other viewers see all public comments + their own private comments to the author.
 */
export function subscribeToPostComments(
  postId: string,
  postAuthorId: string,
  currentUid: string,
  onUpdate: (comments: PostComment[]) => void
): () => void {
  const commentsCol = collection(db, 'posts', postId, 'comments');

  const toComment = (id: string, data: any): PostComment => ({
    id,
    postId: data.postId || postId,
    postAuthorId: data.postAuthorId || postAuthorId,
    authorId: data.authorId || '',
    authorName: data.authorName || 'Athlete',
    authorPhotoUrl: data.authorPhotoUrl || '',
    text: data.text || '',
    isPrivate: Boolean(data.isPrivate),
    createdAt: typeof data.createdAt === 'number' ? data.createdAt : 0,
  });

  if (currentUid === postAuthorId) {
    return onSnapshot(
      query(commentsCol, where('postAuthorId', '==', currentUid), limit(100)),
      (snap) => {
        const list: PostComment[] = [];
        snap.forEach((d) => list.push(toComment(d.id, d.data())));
        list.sort((a, b) => a.createdAt - b.createdAt);
        onUpdate(list);
      },
      (err) => console.warn(`Author comments listener notice (${postId}):`, err)
    );
  }

  const publicComments = new Map<string, PostComment>();
  const myComments = new Map<string, PostComment>();

  const emit = () => {
    const merged = new Map<string, PostComment>();
    publicComments.forEach((c, id) => merged.set(id, c));
    myComments.forEach((c, id) => merged.set(id, c));
    const list = Array.from(merged.values()).sort((a, b) => a.createdAt - b.createdAt);
    onUpdate(list);
  };

  const unsubPublic = onSnapshot(
    query(commentsCol, where('isPrivate', '==', false), limit(100)),
    (snap) => {
      publicComments.clear();
      snap.forEach((d) => publicComments.set(d.id, toComment(d.id, d.data())));
      emit();
    },
    (err) => console.warn(`Public comments listener notice (${postId}):`, err)
  );

  const unsubMine = onSnapshot(
    query(commentsCol, where('authorId', '==', currentUid), limit(50)),
    (snap) => {
      myComments.clear();
      snap.forEach((d) => myComments.set(d.id, toComment(d.id, d.data())));
      emit();
    },
    (err) => console.warn(`Private comments listener notice (${postId}):`, err)
  );

  return () => {
    unsubPublic();
    unsubMine();
  };
}

export async function addPostComment(
  post: SocialPost,
  author: { uid: string; name: string; photoUrl: string },
  rawText: string,
  isPrivate: boolean
): Promise<void> {
  const verifiedUid = requireAuthenticatedUid();
  const cleanText = rawText.trim().slice(0, 500);
  if (!cleanText) return;

  // Author commenting on their own post is always a public comment for viewers of the post
  const effectivePrivate = verifiedUid === post.authorId ? false : Boolean(isPrivate);

  const commentRef = doc(collection(db, 'posts', post.id, 'comments'));
  const postRef = doc(db, 'posts', post.id);

  const batch = writeBatch(db);
  batch.set(commentRef, {
    postId: post.id,
    postAuthorId: post.authorId,
    authorId: verifiedUid,
    authorName: (author.name || 'Athlete').trim().slice(0, 100),
    authorPhotoUrl: (author.photoUrl || '').slice(0, 195_000),
    text: cleanText,
    isPrivate: effectivePrivate,
    createdAt: Date.now(),
  });

  if (!effectivePrivate) {
    batch.update(postRef, { commentCount: increment(1) });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `posts/${post.id}/comments/${commentRef.id}`);
    throw err;
  }
}

/**
 * Instagram comment deletion rule:
 * Strictly only the comment's author OR the post's author may delete a comment.
 */
export async function deletePostComment(post: SocialPost, comment: PostComment): Promise<void> {
  const verifiedUid = requireAuthenticatedUid();
  const isCommentOwner = comment.authorId === verifiedUid;
  const isParentPostOwner = post.authorId === verifiedUid;

  if (!isCommentOwner && !isParentPostOwner) {
    throw new Error('Only the comment author or post author can delete this comment.');
  }

  const commentRef = doc(db, 'posts', post.id, 'comments', comment.id);
  const postRef = doc(db, 'posts', post.id);

  const batch = writeBatch(db);
  batch.delete(commentRef);
  if (!comment.isPrivate && post.commentCount > 0) {
    batch.update(postRef, { commentCount: increment(-1) });
  }

  try {
    await batch.commit();
  } catch (err) {
    // Fallback if server commentCount was already 0 due to concurrent deletes
    if (!comment.isPrivate) {
      try {
        await deleteDoc(commentRef);
        return;
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.DELETE, `posts/${post.id}/comments/${comment.id}`);
        throw retryErr;
      }
    }
    handleFirestoreError(err, OperationType.DELETE, `posts/${post.id}/comments/${comment.id}`);
    throw err;
  }
}

/**
 * Author-only visibility switch (Public <-> Crewmates Only).
 * Immediately propagates visibility changes to all online subscribers.
 */
export async function updatePostVisibility(
  post: SocialPost,
  newVisibility: PostVisibility
): Promise<void> {
  const verifiedUid = requireAuthenticatedUid();
  if (post.authorId !== verifiedUid) {
    throw new Error('Only the post author can change this post audience.');
  }

  const allowedViewerIds = await fetchCrewmateIds(verifiedUid);
  const postRef = doc(db, 'posts', post.id);

  try {
    await updateDoc(postRef, {
      visibility: newVisibility,
      allowedViewerIds,
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    throw err;
  }
}

/**
 * Author-only edit for caption and location (Instagram Edit Post behavior).
 * Propagates live to all viewers via Firestore onSnapshot.
 */
export async function updatePostDetails(
  post: SocialPost,
  updates: { caption: string; location: string }
): Promise<void> {
  const verifiedUid = requireAuthenticatedUid();
  if (post.authorId !== verifiedUid) {
    throw new Error('Only the post author can edit this post.');
  }

  const postRef = doc(db, 'posts', post.id);
  try {
    await updateDoc(postRef, {
      caption: (updates.caption || '').trim().slice(0, 1000),
      location: (updates.location || '').trim().slice(0, 120),
      updatedAt: Date.now(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `posts/${post.id}`);
    throw err;
  }
}

/**
 * Strictly author-only post deletion (Instagram Delete Post behavior).
 * Enforced both here and in Firestore Security Rules (`existing().authorId == request.auth.uid`).
 * Atomically cleans up likes & comments subcollections and deletes the post so it disappears
 * immediately from every crewmate and public feed.
 */
export async function deleteSocialPost(post: Pick<SocialPost, 'id' | 'authorId'>): Promise<void> {
  const verifiedUid = requireAuthenticatedUid();
  if (!post?.id || post.authorId !== verifiedUid) {
    throw new Error('Only the author who created this post can delete it.');
  }

  const postId = post.id;
  try {
    // Query with postAuthorId filter on comments so Firestore rules allow listing ALL comments (including private ones)
    const [likesSnap, commentsSnap] = await Promise.allSettled([
      getDocs(query(collection(db, 'posts', postId, 'likes'), limit(200))),
      getDocs(
        query(
          collection(db, 'posts', postId, 'comments'),
          where('postAuthorId', '==', verifiedUid),
          limit(200)
        )
      ),
    ]);

    const refsToDelete: DocumentReference[] = [];
    if (likesSnap.status === 'fulfilled') {
      likesSnap.value.forEach((d) => refsToDelete.push(d.ref));
    }
    if (commentsSnap.status === 'fulfilled') {
      commentsSnap.value.forEach((d) => refsToDelete.push(d.ref));
    }

    // Delete subcollection docs in batches before removing parent post doc
    for (let i = 0; i < refsToDelete.length; i += MAX_BATCH_OPS) {
      const chunk = refsToDelete.slice(i, i + MAX_BATCH_OPS);
      const batch = writeBatch(db);
      chunk.forEach((ref) => batch.delete(ref));
      await batch.commit().catch(() => {});
    }

    await deleteDoc(doc(db, 'posts', postId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `posts/${postId}`);
    throw err;
  }
}
