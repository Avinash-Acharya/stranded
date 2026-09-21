import { proxyToEndUserApi } from "@/lib/end-user-proxy";
import { DOCUMENT_MAX_BYTES } from "@/lib/uploads";

// A CUSTOMER ATTACHING A DOCUMENT TO A MESSAGE (21 Sep 2026).
//
// POST-ONLY, AND IT READS NOTHING. The verb is about cost and replay rather
// than about state: this spends a document conversion, and a GET would be
// reachable by a link, a prefetch or a refresh.
//
// NOTHING HERE DECIDES ANYTHING, which is the same sentence every other
// `/api/me/*` proxy carries. The grant (`end_user_uploads`, written only by
// the builder), the size limit, the format list, the conversion and the
// fencing of the converted text all live on the agent Worker in
// `convertEndUserDocument`. This route mints a team-scoped end-user token and
// forwards, so that token never reaches a browser.
//
// THE ONE CHECK THAT IS HERE is the size of the base64 payload, and it is a
// courtesy rather than a limit: rejecting a 40 MB body before it crosses the
// service binding costs nothing, and the real ceiling is re-applied against
// the DECODED bytes on the other side, where it cannot be talked around by
// padding.

/** base64 is four characters per three bytes, plus a little. Compared before
 *  decoding, so an oversized body is refused without allocating it twice. */
const MAX_ENCODED_CHARS = Math.ceil((DOCUMENT_MAX_BYTES * 4) / 3) + 1024;

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    team?: string;
    agent?: string;
    filename?: string;
    dataBase64?: string;
  };
  if (!body.team || !body.agent) {
    return Response.json({ error: "team and agent are both required" }, { status: 400 });
  }
  if (typeof body.filename !== "string" || typeof body.dataBase64 !== "string") {
    return Response.json({ error: "filename and dataBase64 are required" }, { status: 400 });
  }
  if (body.dataBase64.length > MAX_ENCODED_CHARS) {
    return Response.json(
      { error: `That file is bigger than the ${DOCUMENT_MAX_BYTES / 1024 / 1024} MB limit.` },
      { status: 413 },
    );
  }

  return proxyToEndUserApi(request, {
    team: body.team,
    path: "/api/end-user/document",
    body: { agent: body.agent, filename: body.filename, dataBase64: body.dataBase64 },
  });
}
