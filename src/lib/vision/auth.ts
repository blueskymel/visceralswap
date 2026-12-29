export async function authenticateScan(
  authorization: string | null
): Promise<string | null> {
  const token = authorization?.match(
    /^Bearer (.+)$/i
  )?.[1];

  if (!token) return null;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error("Supabase Auth not configured");
  }

  const response = await fetch(
    `${url}/auth/v1/user`,
    {
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    }
  );

  if (!response.ok) return null;

  const user = await response.json();

  return typeof user.id === "string"
    ? user.id
    : null;
}