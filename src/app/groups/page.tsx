
"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";

interface ActivityGroup {
  id: string;
  name: string;
  description: string | null;
  created_by: string;
  created_at: string;
}

interface GroupMember {
  group_id: string;
  user_id: string;
  role: string;
}

interface SocialProfile {
  id: string;
  display_name: string;
}

interface GroupInvitation {
  id: string;
  group_id: string;
  invited_email: string;
  status: string;
  expires_at: string;
  created_at: string;
}

interface InvitationPreview {
  group_name: string;
  expires_at: string;
}

function GroupsContent() {
  const supabase = getSupabaseBrowserClient();
  const router = useRouter();
  const searchParams = useSearchParams();

  const inviteId = searchParams.get("invite") || "";

  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);

  const [groups, setGroups] = useState<ActivityGroup[]>([]);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [profiles, setProfiles] = useState<SocialProfile[]>([]);
  const [invitations, setInvitations] = useState<GroupInvitation[]>([]);

  const [invitationPreview, setInvitationPreview] =
    useState<InvitationPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [groupName, setGroupName] = useState("");
  const [groupDescription, setGroupDescription] = useState("");
  const [inviteEmails, setInviteEmails] = useState<Record<string, string>>({});

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadGroups = useCallback(async () => {
    const { data: groupData, error: groupError } = await supabase
      .from("activity_groups")
      .select("id,name,description,created_by,created_at")
      .order("created_at", { ascending: false });

    if (groupError) throw groupError;

    const groupRows = (groupData ?? []) as ActivityGroup[];
    setGroups(groupRows);

    if (groupRows.length === 0) {
      setMembers([]);
      setProfiles([]);
      return;
    }

    const groupIds = groupRows.map((group) => group.id);

    const { data: memberData, error: memberError } = await supabase
      .from("group_members")
      .select("group_id,user_id,role")
      .in("group_id", groupIds);

    if (memberError) throw memberError;

    const memberRows = (memberData ?? []) as GroupMember[];
    setMembers(memberRows);

    const userIds = [
      ...new Set(memberRows.map((member) => member.user_id)),
    ];

    if (userIds.length > 0) {
      const { data: profileData, error: profileError } = await supabase
        .from("user_profiles")
        .select("id,display_name")
        .in("id", userIds);

      if (profileError) throw profileError;

      setProfiles((profileData ?? []) as SocialProfile[]);
    } else {
      setProfiles([]);
    }
  }, [supabase]);

  const loadInvitations = useCallback(async (email: string) => {
    const { data, error: invitationError } = await supabase
      .from("group_invitations")
      .select("id,group_id,invited_email,status,expires_at,created_at")
      .eq("invited_email", email.toLowerCase())
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    if (invitationError) throw invitationError;

    setInvitations((data ?? []) as GroupInvitation[]);
  }, [supabase]);

  const refresh = useCallback(async (email: string) => {
    await Promise.all([
      loadGroups(),
      loadInvitations(email),
    ]);
  }, [loadGroups, loadInvitations]);

  // Load a limited public preview of an invitation.
  // This works before the invited person has an account.
  useEffect(() => {
    if (!inviteId) {
      setInvitationPreview(null);
      setPreviewLoading(false);
      return;
    }

    let mounted = true;

    async function loadInvitationPreview() {
      setPreviewLoading(true);
      setInvitationPreview(null);

      try {
        const { data, error: previewError } = await supabase.rpc(
          "preview_group_invitation",
          { p_invitation_id: inviteId }
        );

        if (previewError) throw previewError;

        if (!mounted) return;

        const preview = Array.isArray(data) ? data[0] : null;

        setInvitationPreview(
          preview
            ? (preview as InvitationPreview)
            : null
        );
      } catch (err) {
        console.error(
          "Unable to load invitation preview:",
          err instanceof Error ? err.message : err
        );

        if (mounted) {
          setInvitationPreview(null);
        }
      } finally {
        if (mounted) {
          setPreviewLoading(false);
        }
      }
    }

    void loadInvitationPreview();

    return () => {
      mounted = false;
    };
  }, [inviteId, supabase]);

  // Initialise the user's session and listen for authentication changes.
  useEffect(() => {
    let mounted = true;

    async function initialise() {
      try {
        const { data } = await supabase.auth.getSession();

        if (!mounted) return;

        setSession(data.session);

        if (data.session?.user.email) {
          await refresh(data.session.user.email);
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : "Unable to load groups."
          );
        }
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    }

    void initialise();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;

      setSession(nextSession);

      if (nextSession?.user.email) {
        void refresh(nextSession.user.email).catch((err) => {
          if (mounted) {
            setError(
              err instanceof Error
                ? err.message
                : "Unable to load groups."
            );
          }
        });
      } else {
        setGroups([]);
        setMembers([]);
        setProfiles([]);
        setInvitations([]);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [supabase, refresh]);

  async function createGroup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!session || working) return;

    setWorking(true);
    setError("");
    setSuccess("");

    try {
      const { error: insertError } = await supabase
        .from("activity_groups")
        .insert({
          name: groupName.trim(),
          description: groupDescription.trim() || null,
          created_by: session.user.id,
        });

      if (insertError) throw insertError;

      setGroupName("");
      setGroupDescription("");
      setSuccess("Your private group has been created.");

      if (session.user.email) {
        await refresh(session.user.email);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create group."
      );
    } finally {
      setWorking(false);
    }
  }

  async function sendInvitation(groupId: string) {
    if (!session || working) return;

    const email = (inviteEmails[groupId] || "")
      .trim()
      .toLowerCase();

    if (!email) {
      setError(
        "Enter the email address of the person you want to invite."
      );
      return;
    }

    setWorking(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/groups/invite", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          group_id: groupId,
          email,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Unable to send invitation."
        );
      }

      setInviteEmails((current) => ({
        ...current,
        [groupId]: "",
      }));

      setSuccess(`Invitation sent to ${email}.`);

      if (session.user.email) {
        await refresh(session.user.email);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to send invitation."
      );
    } finally {
      setWorking(false);
    }
  }

  async function acceptInvitation(id: string) {
    if (working) return;

    setWorking(true);
    setError("");
    setSuccess("");

    try {
      const { error: acceptError } = await supabase.rpc(
        "accept_group_invitation",
        { p_invitation_id: id }
      );

      if (acceptError) throw acceptError;

      setSuccess("You've joined the group!");

      if (session?.user.email) {
        await refresh(session.user.email);
      }

      router.replace("/groups");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to accept invitation."
      );
    } finally {
      setWorking(false);
    }
  }

  const currentInvitation = invitations.find(
    (invitation) => invitation.id === inviteId
  );

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12">
        Loading your groups...
      </main>
    );
  }

  // Invitation-specific onboarding for people who are not signed in.
  if (!session) {
    const destination = inviteId
      ? `/groups?invite=${encodeURIComponent(inviteId)}`
      : "/groups";

    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 py-12">
        <section className="rounded-2xl border border-slate-200 bg-white p-7">
          {inviteId ? (
            <>
              <p className="text-sm font-semibold text-emerald-700">
                PRIVATE GROUP INVITATION
              </p>

              <h1 className="mt-3 text-2xl font-bold text-slate-900">
                You're invited!
              </h1>

              {previewLoading ? (
                <p className="mt-4 text-sm text-slate-500">
                  Loading your invitation...
                </p>
              ) : invitationPreview ? (
                <>
                  <p className="mt-4 text-slate-600">
                    You've been invited to join:
                  </p>

                  <div className="mt-3 rounded-xl bg-emerald-50 p-4">
                    <h2 className="text-xl font-semibold text-emerald-900">
                      {invitationPreview.group_name}
                    </h2>

                    <p className="mt-1 text-xs text-emerald-800">
                      Private VisceralSwap group
                    </p>
                  </div>

                  <p className="mt-4 text-sm leading-relaxed text-slate-600">
                    Create your free account or sign in to join your
                    family and friends. Share activities, encourage
                    each other and work towards your health and
                    fitness goals together.
                  </p>

                  <p className="mt-3 text-xs text-slate-500">
                    Use the email address that received this
                    invitation. The invitation expires{" "}
                    {new Date(
                      invitationPreview.expires_at
                    ).toLocaleDateString()}.
                  </p>

                  <Link
                    href={`/login?next=${encodeURIComponent(destination)}`}
                    className="mt-6 inline-block w-full rounded-xl bg-emerald-600 px-5 py-3 text-center font-semibold text-white hover:bg-emerald-700"
                  >
                    Create free account and join
                  </Link>

                  <p className="mt-4 text-center text-xs text-slate-500">
                    Already have an account? Enter the same email
                    address to sign in.
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-4 text-sm leading-relaxed text-slate-600">
                    This invitation is unavailable. It may have
                    expired, already been accepted or been revoked.
                  </p>

                  <Link
                    href="/groups"
                    className="mt-6 inline-block rounded-xl border border-slate-300 px-5 py-3 text-sm font-semibold text-slate-700"
                  >
                    Go to Groups
                  </Link>
                </>
              )}
            </>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-slate-900">
                Your Groups
              </h1>

              <p className="mt-3 text-sm text-slate-600">
                Sign in to create a private group, invite friends
                and track your health and fitness journey together.
              </p>

              <Link
                href={`/login?next=${encodeURIComponent(destination)}`}
                className="mt-6 inline-block rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white"
              >
                Sign in
              </Link>
            </>
          )}
        </section>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-10">
      <header>
        <p className="text-sm font-semibold text-emerald-700">
          YOUR COMMUNITY
        </p>

        <h1 className="mt-2 text-3xl font-bold">
          Private Groups
        </h1>

        <p className="mt-3 max-w-2xl text-slate-600">
          Create a private space for family and friends to support
          each other as you work towards your health and fitness goals.
        </p>

        <p className="mt-2 text-sm text-slate-500">
          Your groups are private. Only members can see group information.
        </p>
      </header>

      {error && (
        <p
          role="alert"
          className="rounded-xl bg-red-50 p-4 text-sm text-red-800"
        >
          {error}
        </p>
      )}

      {success && (
        <p
          role="status"
          className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800"
        >
          {success}
        </p>
      )}

      {inviteId && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6">
          <h2 className="text-lg font-semibold">
            Group invitation
          </h2>

          {currentInvitation ? (
            <>
              <p className="mt-2 text-sm text-slate-700">
                You've been invited to join a private VisceralSwap group.
              </p>

              <button
                type="button"
                disabled={working}
                onClick={() => void acceptInvitation(inviteId)}
                className="mt-4 rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
              >
                {working ? "Joining..." : "Accept invitation"}
              </button>
            </>
          ) : (
            <p className="mt-2 text-sm text-slate-700">
              This invitation is not available for your signed-in
              email address, or it has expired or already been accepted.
            </p>
          )}
        </section>
      )}

      {invitations.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6">
          <h2 className="text-xl font-semibold">
            Invitations for you
          </h2>

          <div className="mt-4 space-y-3">
            {invitations.map((invitation) => (
              <div
                key={invitation.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4"
              >
                <div>
                  <p className="font-medium">
                    Private group invitation
                  </p>

                  <p className="mt-1 text-xs text-slate-500">
                    Expires{" "}
                    {new Date(
                      invitation.expires_at
                    ).toLocaleDateString()}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={working}
                  onClick={() => void acceptInvitation(invitation.id)}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Accept
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-xl font-semibold">
          Create a group
        </h2>

        <p className="mt-1 text-sm text-slate-500">
          For example, family fitness, weekend runners or a health challenge.
        </p>

        <form onSubmit={createGroup} className="mt-5 space-y-4">
          <label className="block text-sm font-medium">
            Group name

            <input
              required
              minLength={2}
              maxLength={80}
              value={groupName}
              onChange={(event) => setGroupName(event.target.value)}
              placeholder="e.g. Family Fitness"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3"
            />
          </label>

          <label className="block text-sm font-medium">
            Description (optional)

            <textarea
              maxLength={500}
              rows={3}
              value={groupDescription}
              onChange={(event) => setGroupDescription(event.target.value)}
              placeholder="What brings your group together?"
              className="mt-1.5 w-full rounded-xl border border-slate-300 px-4 py-3"
            />
          </label>

          <button
            type="submit"
            disabled={working}
            className="rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white disabled:opacity-50"
          >
            {working ? "Please wait..." : "Create private group"}
          </button>
        </form>
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold">
            Your groups
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Only members of each group can see its membership.
          </p>
        </div>

        {groups.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <h3 className="font-semibold">
              You haven't joined any groups yet
            </h3>

            <p className="mt-2 text-sm text-slate-500">
              Create your first group above and invite someone to join you.
            </p>
          </div>
        ) : (
          groups.map((group) => {
            const groupMembers = members.filter(
              (member) => member.group_id === group.id
            );

            const isAdmin = groupMembers.some(
              (member) =>
                member.user_id === session.user.id &&
                (member.role === "owner" || member.role === "admin")
            );

            return (
              <article
                key={group.id}
                className="rounded-2xl border border-slate-200 bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      {group.name}
                    </h3>

                    {group.description && (
                      <p className="mt-1 text-sm text-slate-600">
                        {group.description}
                      </p>
                    )}

                    <p className="mt-2 text-xs text-slate-500">
                      Created{" "}
                      {new Date(
                        group.created_at
                      ).toLocaleDateString()}
                      {" · "}
                      {groupMembers.length}{" "}
                      {groupMembers.length === 1 ? "member" : "members"}
                    </p>
                  </div>

                  <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                    Private
                  </span>
                </div>

                {/* Open this group's private activity feed. */}
                <div className="mt-4">
                  <Link
                    href={`/groups/${group.id}`}
                    className="inline-flex rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    View group activity
                  </Link>
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <h4 className="text-sm font-semibold">
                    Members
                  </h4>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {groupMembers.map((member) => {
                      const profile = profiles.find(
                        (item) => item.id === member.user_id
                      );

                      return (
                        <span
                          key={member.user_id}
                          className="rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-700"
                        >
                          {profile?.display_name || "Member"}
                          {member.role === "owner" ? " · Owner" : ""}
                          {member.role === "admin" ? " · Admin" : ""}
                        </span>
                      );
                    })}
                  </div>
                </div>

                {isAdmin && (
                  <div className="mt-5 border-t border-slate-100 pt-4">
                    <h4 className="text-sm font-semibold">
                      Invite someone
                    </h4>

                    <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="email"
                        value={inviteEmails[group.id] || ""}
                        onChange={(event) =>
                          setInviteEmails((current) => ({
                            ...current,
                            [group.id]: event.target.value,
                          }))
                        }
                        placeholder="friend@example.com"
                        className="min-w-0 flex-1 rounded-xl border border-slate-300 px-4 py-3 text-sm"
                      />

                      <button
                        type="button"
                        disabled={working}
                        onClick={() => void sendInvitation(group.id)}
                        className="rounded-xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
                      >
                        Send invitation
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })
        )}
      </section>
    </main>
  );
}

export default function GroupsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12">
          Loading groups...
        </main>
      }
    >
      <GroupsContent />
    </Suspense>
  );
}
