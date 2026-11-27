export default async function handler(req, res) {
  const { code } = req.query;

  if (!code) {
    return res.status(400).send("Missing authorization code");
  }

  const clientId = process.env.ZOOM_CLIENT_ID;
  const clientSecret = process.env.ZOOM_CLIENT_SECRET;
  const redirectUri = `${process.env.VERCEL_PROJECT_PRODUCTION_URL ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL : "https://zoom-overlay-app.vercel.app"}/api/oauth/callback`;

  try {
    // Exchange authorization code for access token
    const tokenRes = await fetch("https://zoom.us/oauth/token", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
      }),
    });

    const tokenData = await tokenRes.json();

    if (!tokenRes.ok) {
      console.error("Token exchange failed:", tokenData);
      return res.status(400).send("OAuth failed — could not exchange code for token");
    }

    // App installed successfully — redirect to a success page
    // The access token is not needed for the overlay (client-side SDK only)
    // but the OAuth flow must complete for Marketplace installation
    return res.redirect("/?installed=true");
  } catch (err) {
    console.error("OAuth error:", err);
    return res.status(500).send("Internal server error during OAuth");
  }
}
