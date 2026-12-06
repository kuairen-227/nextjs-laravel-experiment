import { NextResponse, type NextRequest } from "next/server";

// 未ログイン（セッションCookieなし）で保護ページを開いたらログイン画面へ誘導し、ログイン後に元の画面へ戻す。
// Cookieの有効性そのものはバックエンドが検証する（無効なら画面側が401で再度ログインへ誘導）。
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (request.cookies.has("it_session")) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("next", pathname + search);
  return NextResponse.redirect(url);
}

export const config = {
  // /api, 静的資産, ログイン・登録画面は対象外
  matcher: ["/((?!api|_next|login|register|favicon.ico).*)"],
};
