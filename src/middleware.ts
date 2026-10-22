import { NextRequest, NextResponse } from "next/server";

// Extra laag tegen "cross-site request forgery": een schrijvend verzoek
// (POST/PUT/PATCH/DELETE) naar de API wordt alleen aangenomen als het vanaf de
// app zelf komt. Dit is een aanvulling; de echte toegangscontrole (sessie en
// rechten) gebeurt in elke route zelf.
export function middleware(req: NextRequest) {
  const methode = req.method;
  if (methode === "GET" || methode === "HEAD" || methode === "OPTIONS") return NextResponse.next();

  const site = req.headers.get("sec-fetch-site");
  if (site) {
    if (site === "same-origin" || site === "none") return NextResponse.next();
    return NextResponse.json({ error: "Verzoek geweigerd" }, { status: 403 });
  }

  const origin = req.headers.get("origin");
  if (origin) {
    try {
      const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      if (host && new URL(origin).host === host) return NextResponse.next();
    } catch {
      /* ongeldige Origin: weigeren */
    }
  }
  return NextResponse.json({ error: "Verzoek geweigerd" }, { status: 403 });
}

export const config = { matcher: ["/api/:path*"] };
