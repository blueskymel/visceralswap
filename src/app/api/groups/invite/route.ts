
import { NextRequest, NextResponse } from "next/server";
import { authenticateScan } from "@/lib/vision/auth";

export const runtime = "nodejs";

function getConfig() {
    console.log("[GROUPS] Runtime environment diagnostics", {
  hasResendApiKey: Boolean(process.env.RESEND_API_KEY),
  hasResendFromEmail: Boolean(process.env.RESEND_FROM_EMAIL),
  resendFromEmailType: typeof process.env.RESEND_FROM_EMAIL,
  resendFromEmailLength: process.env.RESEND_FROM_EMAIL?.length ?? null,
  resendKeys: Object.keys(process.env).filter((key) =>
    key.toUpperCase().includes("RESEND")
  ),
});

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const resendKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.RESEND_FROM_EMAIL;

  const missing = [
    !url && "NEXT_PUBLIC_SUPABASE_URL",
    !key && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    !resendKey && "RESEND_API_KEY",
    !fromEmail && "RESEND_FROM_EMAIL",
  ].filter(Boolean);

  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  }

  return {
    url: url!.replace(/\/$/, ""),
    key: key!,
    resendKey: resendKey!,
    fromEmail: fromEmail!,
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
  let stage = "initialisation";

  try {
    stage = "authentication";

    const authorization = req.headers.get("authorization");
    const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
    const userId = await authenticateScan(authorization);

    if (!token || !userId) {
      return NextResponse.json(
        { error: "Please sign in first.", stage },
        { status: 401 }
      );
    }

    stage = "reading_request";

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
        { error: "Invalid group.", stage },
        { status: 400 }
      );
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return NextResponse.json(
        { error: "Enter a valid email address.", stage },
        { status: 400 }
      );
    }

    stage = "checking_configuration";

    const { url, key, resendKey, fromEmail } = getConfig();

    const authHeaders = headers(key, token);

    console.log("[GROUPS] Configuration check", {
      stage,
      supabaseUrlPresent: Boolean(url),
      supabaseAnonKeyPresent: Boolean(key),
      resendApiKeyPresent: Boolean(resendKey),
      resendFromEmailPresent: Boolean(fromEmail),
    });

    // Fetch the group using the caller's own access token.
    // RLS ensures only members can read it.

    stage = "looking_up_group";

    const groupUrl = new URL(`${url}/rest/v1/activity_groups`);
    groupUrl.searchParams.set("id", `eq.${groupId}`);
    groupUrl.searchParams.set("select", "id,name");
    groupUrl.searchParams.set("limit", "1");

    const groupResponse = await fetch(groupUrl.toString(), {
      headers: authHeaders,
      cache: "no-store",
    });

    if (!groupResponse.ok) {
      const detail = await groupResponse.text();

      throw new Error(
        `Group lookup failed (${groupResponse.status}): ${detail.slice(0, 500)}`
      );
    }

    const groups = await groupResponse.json();
    const group = groups[0];

    if (!group) {
      return NextResponse.json(
        { error: "Group not found or you do not have access.", stage },
        { status: 404 }
      );
    }

    // Check that the caller is an admin or owner.

    stage = "checking_group_permissions";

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
      const detail = await memberResponse.text();

      throw new Error(
        `Group permission lookup failed (${memberResponse.status}): ${detail.slice(0, 500)}`
      );
    }

    const members = await memberResponse.json();
    const role = members[0]?.role;

    if (role !== "owner" && role !== "admin") {
      return NextResponse.json(
        { error: "Only group admins can invite members.", stage },
        { status: 403 }
      );
    }

    // Verify the current user's email.

    stage = "checking_current_user";

    const currentUserResponse = await fetch(`${url}/auth/v1/user`, {
      headers: authHeaders,
      cache: "no-store",
    });

    if (!currentUserResponse.ok) {
      const detail = await currentUserResponse.text();

      throw new Error(
        `Current user lookup failed (${currentUserResponse.status}): ${detail.slice(0, 500)}`
      );
    }

    const currentUser = await currentUserResponse.json();

    if (currentUser.email?.toLowerCase() === email) {
      return NextResponse.json(
        { error: "You are already a member of this group.", stage },
        { status: 400 }
      );
    }

    // Create the invitation through the caller's token.
    // Database RLS independently verifies admin rights.

    stage = "creating_invitation";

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

      console.error("[GROUPS] Invitation insert failed", {
        stage,
        status: invitationResponse.status,
        detail: detail.slice(0, 500),
      });

      if (invitationResponse.status === 409) {
        return NextResponse.json(
          {
            error: "There is already a pending invitation for this email.",
            stage,
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error: "Unable to create the invitation.",
          stage,
          detail: detail.slice(0, 500),
        },
        { status: 400 }
      );
    }

    stage = "reading_invitation_response";

    const invitations = await invitationResponse.json();
    const invitation = invitations[0];

    if (!invitation?.id) {
      throw new Error("Invitation was created without an ID.");
    }

    const origin = new URL(req.url).origin;

    const inviteUrl =
      `${origin}/groups?invite=${encodeURIComponent(invitation.id)}`;

    const safeGroupName = escapeHtml(group.name);
    const safeInviteUrl = escapeHtml(inviteUrl);

    // Send the invitation email.

    stage = "sending_invitation_email";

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
        stage,
        status: emailResponse.status,
        detail: detail.slice(0, 500),
      });

      return NextResponse.json(
        {
          invitationCreated: true,
          invitationId: invitation.id,
          error: "The invitation was created, but its email could not be sent. Please check Resend.",
          stage,
          detail: detail.slice(0, 500),
        },
        { status: 502 }
      );
    }

    console.log("[GROUPS] Invitation sent successfully", {
      stage: "completed",
      invitationId: invitation.id,
    });

    return NextResponse.json({
      success: true,
      invitationId: invitation.id,
      message: "Invitation sent.",
    });

  } catch (error) {
    const details = {
      stage,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage:
        error instanceof Error ? error.message : String(error),
      errorStack:
        error instanceof Error ? error.stack : undefined,
    };

    console.error("[GROUPS] Invitation failed", details);

    return NextResponse.json(
      {
        error: "Unable to send the invitation.",
        stage,
        detail: details.errorMessage,
      },
      { status: 500 }
    );
  }
}
