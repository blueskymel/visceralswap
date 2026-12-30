
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

type ActivityType =
  | "running"
  | "walking"
  | "cycling"
  | "gym"
  | "swimming"
  | "other";

interface ActivityGroup {
  id: string;
  name: string;
  description: string | null;
}

interface ActivityPost {
  id: string;
  group_id: string;
  author_id: string;
  activity_type: ActivityType;
  activity_date: string;
  duration_minutes: number | null;
  distance_km: number | null;
  notes: string | null;
  created_at: string;
}

interface ActivityPhoto {
  post_id: string;
  storage_path: string;
}

interface ActivityComment {
  id: string;
  post_id: string;
  group_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author_name: string;
}

interface ActivityReaction {
  id: string;
  post_id: string;
  user_id: string;
}

interface ActivityItem extends ActivityPost {
  author_name: string;
  photo_url: string | null;
  comments: ActivityComment[];
  reaction_count: number;
  reacted_by_me: boolean;
}

const ACTIVITY_LABELS: Record<ActivityType, string> = {
  running: "Running",
  walking: "Walking",
  cycling: "Cycling",
  gym: "Gym",
  swimming: "Swimming",
  other: "Other",
};

export default function GroupActivityPage() {
  const params = useParams<{ groupId: string }>();
  const groupId = params.groupId;
  const supabase = getSupabaseBrowserClient();

  const [session, setSession] = useState<Session | null>(null);
  const [group, setGroup] = useState<ActivityGroup | null>(null);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [activityType, setActivityType] =
    useState<ActivityType>("running");
  const [activityDate, setActivityDate] = useState(() => {
    const now = new Date();
    const local = new Date(
      now.getTime() - now.getTimezoneOffset() * 60000
    );
    return local.toISOString().slice(0, 16);
  });
  const [duration, setDuration] = useState("");
  const [distance, setDistance] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [commentDrafts, setCommentDrafts] =
    useState<Record<string, string>>({});
  const [commentingPost, setCommentingPost] =
    useState<string | null>(null);
  const [reactingPost, setReactingPost] =
    useState<string | null>(null);

  const loadActivities = useCallback(async () => {
    const { data: groupData, error: groupError } = await supabase
      .from("activity_groups")
      .select("id,name,description")
      .eq("id", groupId)
      .single();

    if (groupError) throw groupError;

    setGroup(groupData as ActivityGroup);

    const { data: postData, error: postError } = await supabase
      .from("activity_posts")
      .select(
        "id,group_id,author_id,activity_type,activity_date,duration_minutes,distance_km,notes,created_at"
      )
      .eq("group_id", groupId)
      .order("activity_date", { ascending: false })
      .limit(100);

    if (postError) throw postError;

    const posts = (postData ?? []) as ActivityPost[];

    if (posts.length === 0) {
      setActivities([]);
      return;
    }

    const postIds = posts.map((post) => post.id);

    const [
      { data: profileData, error: profileError },
      { data: photoData, error: photoError },
      { data: commentData, error: commentError },
      { data: reactionData, error: reactionError },
    ] = await Promise.all([
      supabase
        .from("user_profiles")
        .select("id,display_name"),
      supabase
        .from("activity_photos")
        .select("post_id,storage_path")
        .in("post_id", postIds),
      supabase
        .from("activity_comments")
        .select("id,post_id,group_id,author_id,body,created_at")
        .in("post_id", postIds)
        .order("created_at", { ascending: true }),
      supabase
        .from("activity_reactions")
        .select("id,post_id,user_id")
        .in("post_id", postIds),
    ]);

    if (profileError) throw profileError;
    if (photoError) throw photoError;
    if (commentError) throw commentError;
    if (reactionError) throw reactionError;

    const profiles = profileData ?? [];
    const profileMap = new Map(
      profiles.map((profile) => [
        profile.id,
        profile.display_name,
      ])
    );

    const photoMap = new Map(
      ((photoData ?? []) as ActivityPhoto[]).map((item) => [
        item.post_id,
        item.storage_path,
      ])
    );

    const comments = (commentData ?? []) as Omit<
      ActivityComment,
      "author_name"
    >[];

    const reactions = (reactionData ?? []) as ActivityReaction[];

    const commentsByPost = new Map<string, ActivityComment[]>();

    for (const comment of comments) {
      const existing = commentsByPost.get(comment.post_id) ?? [];

      existing.push({
        ...comment,
        author_name: profileMap.get(comment.author_id) || "Member",
      });

      commentsByPost.set(comment.post_id, existing);
    }

    const reactionsByPost = new Map<string, ActivityReaction[]>();

    for (const reaction of reactions) {
      const existing = reactionsByPost.get(reaction.post_id) ?? [];
      existing.push(reaction);
      reactionsByPost.set(reaction.post_id, existing);
    }

    const items = await Promise.all(
      posts.map(async (post) => {
        const storagePath = photoMap.get(post.id);
        let photoUrl: string | null = null;

        if (storagePath) {
          const { data } = await supabase.storage
            .from("activity-photos")
            .createSignedUrl(storagePath, 60 * 60);

          photoUrl = data?.signedUrl ?? null;
        }

        const postReactions = reactionsByPost.get(post.id) ?? [];

        return {
          ...post,
          author_name: profileMap.get(post.author_id) || "Member",
          photo_url: photoUrl,
          comments: commentsByPost.get(post.id) ?? [],
          reaction_count: postReactions.length,
          reacted_by_me: postReactions.some(
            (reaction) => reaction.user_id === session?.user.id
          ),
        };
      })
    );

    setActivities(items);
  }, [groupId, supabase, session?.user.id]);

  useEffect(() => {
    let mounted = true;

    async function initialise() {
      try {
        const { data } = await supabase.auth.getSession();

        if (!mounted) return;

        setSession(data.session);

        if (!data.session) {
          setLoading(false);
          return;
        }

        await loadActivities();
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load group activities."
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    }

    void initialise();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;

      setSession(nextSession);

      if (!nextSession) {
        setActivities([]);
        return;
      }

      void loadActivities().catch((err) => {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load activities."
          );
        }
      });
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase, loadActivities]);

  async function createPost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!session || working) return;

    setWorking(true);
    setError("");
    setSuccess("");

    let createdPostId: string | null = null;
    let uploadedPath: string | null = null;

    try {
      if (photo) {
        const allowedTypes = [
          "image/jpeg",
          "image/png",
          "image/webp",
        ];

        if (!allowedTypes.includes(photo.type)) {
          throw new Error("Choose a JPG, PNG or WebP image.");
        }

        if (photo.size > 10 * 1024 * 1024) {
          throw new Error("Your photo must be 10 MB or smaller.");
        }
      }

      const durationValue = duration ? Number(duration) : null;
      const distanceValue = distance ? Number(distance) : null;

      if (
        durationValue !== null &&
        (!Number.isInteger(durationValue) ||
          durationValue < 1 ||
          durationValue > 1440)
      ) {
        throw new Error("Enter a valid duration in minutes.");
      }

      if (
        distanceValue !== null &&
        (!Number.isFinite(distanceValue) ||
          distanceValue <= 0 ||
          distanceValue > 1000)
      ) {
        throw new Error("Enter a valid distance in kilometres.");
      }

      const { data: post, error: postError } = await supabase
        .from("activity_posts")
        .insert({
          group_id: groupId,
          author_id: session.user.id,
          activity_type: activityType,
          activity_date: new Date(activityDate).toISOString(),
          duration_minutes: durationValue,
          distance_km: distanceValue,
          notes: notes.trim() || null,
        })
        .select("id")
        .single();

      if (postError) throw postError;

      createdPostId = post.id;

      if (photo) {
        const extension =
          photo.type === "image/png"
            ? "png"
            : photo.type === "image/webp"
              ? "webp"
              : "jpg";

        const storagePath =
          `${groupId}/${session.user.id}/${post.id}/photo.${extension}`;

        const { error: uploadError } = await supabase.storage
          .from("activity-photos")
          .upload(storagePath, photo, {
            contentType: photo.type,
            upsert: false,
          });

        if (uploadError) throw uploadError;

        uploadedPath = storagePath;

        const { error: metadataError } = await supabase
          .from("activity_photos")
          .insert({
            post_id: post.id,
            group_id: groupId,
            storage_path: storagePath,
            mime_type: photo.type,
            byte_size: photo.size,
          });

        if (metadataError) throw metadataError;
      }

      setDuration("");
      setDistance("");
      setNotes("");
      setPhoto(null);

      const fileInput = document.getElementById(
        "activity-photo"
      ) as HTMLInputElement | null;

      if (fileInput) fileInput.value = "";

      setSuccess("Your activity has been shared with the group.");

      await loadActivities();
    } catch (err) {
      if (uploadedPath) {
        await supabase.storage
          .from("activity-photos")
          .remove([uploadedPath]);
      }

      if (createdPostId) {
        await supabase
          .from("activity_posts")
          .delete()
          .eq("id", createdPostId);
      }

      setError(
        err instanceof Error
          ? err.message
          : "Unable to share your activity."
      );
    } finally {
      setWorking(false);
    }
  }

  async function toggleReaction(activity: ActivityItem) {
    if (!session || reactingPost) return;

    setReactingPost(activity.id);
    setError("");

    try {
      if (activity.reacted_by_me) {
        const { error: deleteError } = await supabase
          .from("activity_reactions")
          .delete()
          .eq("post_id", activity.id)
          .eq("user_id", session.user.id);

        if (deleteError) throw deleteError;
      } else {
        const { error: insertError } = await supabase
          .from("activity_reactions")
          .insert({
            post_id: activity.id,
            group_id: groupId,
            user_id: session.user.id,
            reaction_type: "like",
          });

        if (insertError) throw insertError;
      }

      await loadActivities();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update your reaction."
      );
    } finally {
      setReactingPost(null);
    }
  }

  async function addComment(
    event: FormEvent<HTMLFormElement>,
    activity: ActivityItem
  ) {
    event.preventDefault();

    if (!session || commentingPost) return;

    const body = (commentDrafts[activity.id] ?? "").trim();

    if (!body) return;

    if (body.length > 500) {
      setError("Comments must be 500 characters or fewer.");
      return;
    }

    setCommentingPost(activity.id);
    setError("");
    setSuccess("");

    try {
      const { error: insertError } = await supabase
        .from("activity_comments")
        .insert({
          post_id: activity.id,
          group_id: groupId,
          author_id: session.user.id,
          body,
        });

      if (insertError) throw insertError;

      setCommentDrafts((current) => ({
        ...current,
        [activity.id]: "",
      }));

      await loadActivities();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to add your comment."
      );
    } finally {
      setCommentingPost(null);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl flex-1 px-4 py-12">
        Loading group activities...
      </main>
    );
  }

  if (!session) {
    const destination = `/groups/${groupId}`;

    return (
      <main className="mx-auto max-w-xl flex-1 px-4 py-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-7">
          <h1 className="text-2xl font-bold">Group activities</h1>
          <p className="mt-3 text-slate-600">
            Sign in to view and share activities with your group.
          </p>
          <Link
            href={`/login?next=${encodeURIComponent(destination)}`}
            className="mt-6 inline-block rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white"
          >
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-3xl flex-1 space-y-6 px-4 py-10 pb-24">
      <div>
        <Link
          href="/groups"
          className="text-sm font-medium text-emerald-700 hover:underline"
        >
          ← Back to groups
        </Link>

        <p className="mt-5 text-sm font-semibold text-emerald-700">
          PRIVATE GROUP
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          {group?.name || "Group activities"}
        </h1>

        {group?.description && (
          <p className="mt-2 text-slate-600">{group.description}</p>
        )}

        <p className="mt-2 text-sm text-slate-500">
          Shared activities are visible only to members of this group.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-800">
          {error}
        </p>
      )}

      {success && (
        <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">
          {success}
        </p>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-semibold">Share an activity</h2>
        <p className="mt-1 text-sm text-slate-500">
          Record a workout, walk or other activity with your group.
        </p>

        <form onSubmit={createPost} className="mt-5 space-y-4">
          <label className="block text-sm font-medium">
            Activity
            <select
              value={activityType}
              onChange={(event) =>
                setActivityType(event.target.value as ActivityType)
              }
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3"
            >
              {Object.entries(ACTIVITY_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm font-medium">
            Date and time
            <input
              type="datetime-local"
              required
              value={activityDate}
              onChange={(event) => setActivityDate(event.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3"
            />
          </label>

          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm font-medium">
              Duration (minutes)
              <input
                type="number"
                min="1"
                max="1440"
                value={duration}
                onChange={(event) => setDuration(event.target.value)}
                placeholder="e.g. 45"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3"
              />
            </label>

            <label className="block text-sm font-medium">
              Distance (km)
              <input
                type="number"
                min="0.01"
                max="1000"
                step="0.01"
                value={distance}
                onChange={(event) => setDistance(event.target.value)}
                placeholder="e.g. 5.2"
                className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3"
              />
            </label>
          </div>

          <label className="block text-sm font-medium">
            Notes (optional)
            <textarea
              rows={3}
              maxLength={1000}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="How did it go?"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3"
            />
          </label>

          <label className="block text-sm font-medium">
            Photo (optional)
            <input
              id="activity-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) =>
                setPhoto(event.target.files?.[0] ?? null)
              }
              className="mt-1.5 block w-full text-sm text-slate-600"
            />
            <span className="mt-1 block text-xs text-slate-500">
              JPG, PNG or WebP. Maximum 10 MB.
            </span>
          </label>

          <button
            type="submit"
            disabled={working}
            className="w-full rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
          >
            {working ? "Sharing..." : "Share activity"}
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">Group activity</h2>
          <p className="mt-1 text-sm text-slate-500">
            Recent activities shared by your group.
          </p>
        </div>

        {activities.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <h3 className="font-semibold">No activities yet</h3>
            <p className="mt-2 text-sm text-slate-500">
              Share the first activity and get your group moving.
            </p>
          </div>
        ) : (
          activities.map((activity) => (
            <article
              key={activity.id}
              className="overflow-hidden rounded-2xl border border-slate-200 bg-white"
            >
              <div className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold">
                      {activity.author_name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-500">
                      {new Date(activity.activity_date).toLocaleString()}
                    </p>
                  </div>

                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                    {ACTIVITY_LABELS[activity.activity_type]}
                  </span>
                </div>

                <div className="mt-4 flex flex-wrap gap-4 text-sm text-slate-700">
                  {activity.duration_minutes !== null && (
                    <span>
                      <strong>{activity.duration_minutes}</strong> min
                    </span>
                  )}
                  {activity.distance_km !== null && (
                    <span>
                      <strong>{activity.distance_km}</strong> km
                    </span>
                  )}
                </div>

                {activity.notes && (
                  <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                    {activity.notes}
                  </p>
                )}
              </div>

              {activity.photo_url && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activity.photo_url}
                  alt={`${ACTIVITY_LABELS[activity.activity_type]} activity`}
                  className="max-h-[480px] w-full object-cover"
                />
              )}

              <div className="border-t border-slate-100 px-5 py-4">
                <button
                  type="button"
                  disabled={reactingPost === activity.id}
                  onClick={() => void toggleReaction(activity)}
                  aria-pressed={activity.reacted_by_me}
                  className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
                    activity.reacted_by_me
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {activity.reacted_by_me ? "♥ Liked" : "♡ Like"}
                  {" · "}
                  {activity.reaction_count}
                </button>

                <div className="mt-5">
                  <h4 className="text-sm font-semibold">
                    Comments ({activity.comments.length})
                  </h4>

                  {activity.comments.length > 0 && (
                    <div className="mt-3 space-y-3">
                      {activity.comments.map((comment) => (
                        <div
                          key={comment.id}
                          className="rounded-xl bg-slate-50 p-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-800">
                              {comment.author_name}
                            </span>
                            <time className="text-xs text-slate-400">
                              {new Date(comment.created_at).toLocaleString()}
                            </time>
                          </div>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">
                            {comment.body}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(event) => void addComment(event, activity)}
                    className="mt-3 flex flex-col gap-2 sm:flex-row"
                  >
                    <label className="sr-only" htmlFor={`comment-${activity.id}`}>
                      Write a comment
                    </label>
                    <input
                      id={`comment-${activity.id}`}
                      type="text"
                      maxLength={500}
                      value={commentDrafts[activity.id] ?? ""}
                      onChange={(event) =>
                        setCommentDrafts((current) => ({
                          ...current,
                          [activity.id]: event.target.value,
                        }))
                      }
                      placeholder="Write a supportive comment..."
                      className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm"
                    />
                    <button
                      type="submit"
                      disabled={
                        commentingPost === activity.id ||
                        !(commentDrafts[activity.id] ?? "").trim()
                      }
                      className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {commentingPost === activity.id
                        ? "Posting..."
                        : "Comment"}
                    </button>
                  </form>
                </div>
              </div>
            </article>
          ))
        )}
      </section>
    </main>
  );
}
