// "Photo of the label": when a barcode is found but has no nutrition (or the
// food isn't anywhere), you take a photo of the nutrition label and Claude
// reads the numbers off it for you to check before saving.
// Runs only when you send a photo. Protected by the sign-in lock like every
// other page.
import Anthropic from "@anthropic-ai/sdk";
import { LABEL_RULES, MODEL, SCHEMA, errorResponse, labelFromResponse, toFood } from "../../../lib/label-ai";

const SYSTEM = `You read nutrition labels from photos and report the numbers.

The user sends one to three photos of a food package: the nutrition label, and maybe the front. Copy the numbers exactly as printed. Never estimate or guess a number you can't read clearly: use -1 for it. If no nutrition label is readable in any photo, set found to false.

${LABEL_RULES}

name is the product name as printed on the package, without the brand. If no photo shows it, use the name the user gives, if any, otherwise "". brand is the brand if shown, otherwise "". sourceUrl and sourceName are always "". Keep note to one short sentence about anything unclear (for example a number that was blurry), or "".`;

export const maxDuration = 60;

const TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
let client = null;

export async function POST(request) {
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: "nokey" }, { status: 503 });

  let body = {};
  try {
    body = await request.json();
  } catch {}
  const images = (Array.isArray(body.images) ? body.images : [])
    .slice(0, 3)
    .map((src) => /^data:([^;]+);base64,(.+)$/.exec(String(src || "")))
    .filter((m) => m && TYPES.includes(m[1]));
  if (!images.length) return Response.json({ error: "empty" }, { status: 400 });
  const hint = String(body.name || "").trim().slice(0, 120);
  const barcode = String(body.barcode || "").replace(/\D/g, "").slice(0, 20) || null;

  client ??= new Anthropic();
  try {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: [
            ...images.map((m) => ({ type: "image", source: { type: "base64", media_type: m[1], data: m[2] } })),
            { type: "text", text: hint ? `Read this nutrition label. The food is probably: ${hint}` : "Read this nutrition label." },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") return Response.json({ error: "failed", detail: "declined" }, { status: 502 });
    const label = labelFromResponse(response);
    if (!label) return Response.json({ error: "failed", detail: `unreadable answer (${response.stop_reason})` }, { status: 502 });
    if (!label.found) return Response.json({ found: false });
    const food = toFood({ ...label, name: label.name || hint }, { source: "photo", sourceUrl: null, barcode });
    if (!food) return Response.json({ found: false });
    return Response.json({ found: true, food, note: label.note || null });
  } catch (err) {
    return errorResponse(err, "label-photo");
  }
}
