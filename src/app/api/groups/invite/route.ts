
import { NextRequest, NextResponse } from "next/server";
import { authenticateScan } from "@/lib/vision/auth";

export const runtime = "nodejs";

function getConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL;

  if (!url || !key || !resendKey || !fromEmail) {
    throw new Error("Group invitation configuration is missing.");
  }

  return {
    url: url.replace(/\/$/, ""),
    key,
    resendKey,
    fromEmail,
  };
}

function headers(key: string, token: string) {
  return {
    apikey: key,
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });
}

export async function POST(req: NextRequest) {
  try {
    const authorization = req.headers.get("authorization");
    const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
    const userId = await authenticateScan(authorization);

    if (!token || !userId) {
      return NextResponse.json(
        { error: "Please sign in first." },
        { status: 401 }
      );
    }

    const body = await req.json();

    const groupId =
      typeof body.group_id === "string" ? body.group_id : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(groupId)
    ) {
      return NextResponse.json(
        { error: "Invalid group." },
        { status: 400 }
      );
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json(
        { error: "Enter a valid email address." },
        { status: 400 }
      );
    }

    const { url, key, resendKey, fromEmail } = getConfig();
    const authHeaders = headers(key, token);

    // Fetch the group using the caller's own access token.
    // RLS ensures only members can read it.
    const groupUrl = new URL(`${url}/rest/v1/activity_groups`);
    groupUrl.searchParams.set("id", `eq.${groupId}`);
    groupUrl.searchParams.set("select", "id,name");
    groupUrl.searchParams.set("limit", "1");

    const groupResponse = await fetch(groupUrl.toString(), {
      headers: authHeaders,
      cache: "no-store",
    });

    if (!groupResponse.ok) {
      throw new Error("Unable to verify group access.");
    }

    const groups = await groupResponse.json();
    const group = groups[0];

    if (!group) {
      return NextResponse.json(
        { error: "Group not found or you do not have access." },
        { status: 404 }
      );
    }

    // Check that the caller is an admin or owner.
    const memberUrl = new URL(`${url}/rest/v1/group_members`);
    memberUrl.searchParams.set("group_id", `eq.${groupId}`);
    memberUrl.searchParams.set("user_id", `eq.${userId}`);
    memberUrl.searchParams.set("select", "role");
    memberUrl.searchParams.set("limit", "1");

    const memberResponse = await fetch(memberUrl.toString(), {
      headers: authHeaders,
      cache: "no-store",
    });

    if (!memberResponse.ok) {
      throw new Error("Unable to verify group permissions.");
    }

    const members = await memberResponse.json();
    const role = members[0]?.role;

    if (role !== "owner" && role !== "admin") {
      return NextResponse.json(
        { error: "Only group admins can invite members." },
        { status: 403 }
      );
    }

    const currentUserResponse = await fetch(`${url}/auth/v1/user`, {
      headers: authHeaders,
      cache: "no-store",
    });

    if (!currentUserResponse.ok) {
      throw new Error("Unable to verify your account.");
    }

    const currentUser = await currentUserResponse.json();

    if (currentUser.email?.toLowerCase() === email) {
      return NextResponse.json(
        { error: "You are already a member of this group." },
        { status: 400 }
      );
    }

    // Create the invitation through the caller's token.
    // The database RLS policy independently verifies admin rights.
    const invitationResponse = await fetch(
      `${url}/rest/v1/group_invitations`,
      {
        method: "POST",
        headers: {
          ...authHeaders,
          Prefer: "return=representation",
        },
        body: JSON.stringify({
          group_id: groupId,
          invited_email: email,
          invited_by: userId,
        }),
        cache: "no-store",
      }
    );

    if (!invitationResponse.ok) {
      const detail = await invitationResponse.text();

      if (invitationResponse.status === 409) {
        return NextResponse.json(
          { error: "There is already a pending invitation for this email." },
          { status: 409 }
        );
      }

      console.error("[GROUPS] Invitation insert failed", {
        status: invitationResponse.status,
        detail: detail.slice(0, 500),
      });

      return NextResponse.json(
        { error: "Unable to create the invitation." },
        { status: 400 }
      );
    }

    const invitations = await invitationResponse.json();
    const invitation = invitations[0];

    if (!invitation?.id) {
      throw new Error("Invitation was created without an ID.");
    }

    const origin = new URL(req.url).origin;
    const inviteUrl = `${origin}/groups?invite=${encodeURIComponent(invitation.id)}`;

    const safeGroupName = escapeHtml(group.name);
    const safeInviteUrl = escapeHtml(inviteUrl);

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: `VisceralSwap <${fromEmail}>`,
        to: [email],
        subject: `You're invited to join ${group.name} on VisceralSwap`,
        html: `
          <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#0f172a">
            <h2>You're invited!</h2>
            <p>You've been invited to join the private VisceralSwap group
            <strong>${safeGroupName}</strong>.</p>
            <p>Join your family or friends as you work towards your health and fitness goals.</p>
            <p style="margin:28px 0">
              <a href="${safeInviteUrl}"
                 style="background:#059669;color:white;padding:13px 20px;border-radius:8px;text-decoration:none;font-weight:bold">
                View invitation
              </a>
            </p>
            <p style="font-size:13px;color:#64748b">
              This invitation expires in seven days. Sign in using the email address
              that received this invitation.
            </p>
          </div>
        `,
      }),
    });

    if (!emailResponse.ok) {
      const detail = await emailResponse.text();

      console.error("[GROUPS] Resend delivery failed", {
        status: emailResponse.status,
        detail: detail.slice(0, 500),
      });

      return NextResponse.json(
        {
          invitationCreated: true,
          invitationId: invitation.id,
          error: "The invitation was created, but its email could not be sent. Please check Resend.",
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      invitationId: invitation.id,
      message: "Invitation sent.",
    });
  } catch (error) {
    console.error("[GROUPS] Invitation failed", error);

    return NextResponse.json(
      { error: "Unable to send the invitation." },
      { status: 500 }
    );
  }
}
