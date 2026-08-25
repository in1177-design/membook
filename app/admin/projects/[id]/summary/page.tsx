import { notFound } from "next/navigation";
import { prisma } from "../../../../../lib/prisma";
import BlessingsSummary from "./BlessingsSummary";

export const dynamic = "force-dynamic";

// "כל הברכות" — a read-only, numbered overview of every submission collected
// so far: photo, blessing, each answered question with its answer, and the
// invitee's current status pill (same computation as InviteesTable's own
// statusOf, duplicated here since this page has no other reason to import a
// "use client" table component). Ordered by submittedAt so the numbering
// matches the order submissions actually came in.
export default async function BlessingsSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const project = await prisma.project.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      defaultLanguage: true,
      questions: {
        orderBy: { sortOrder: "asc" },
        select: { id: true, textHe: true, textRu: true, textEn: true },
      },
      invitees: {
        where: { submission: { isNot: null } },
        select: {
          id: true,
          name: true,
          name2: true,
          language: true,
          manualStatus: true,
          submission: {
            select: {
              submittedAt: true,
              completedAt: true,
              blessingText: true,
              blessingSignedBy: true,
              additionalText: true,
              answers: { select: { questionId: true, text: true } },
              mediaAssets: { orderBy: { createdAt: "asc" }, take: 1, select: { id: true, url: true } },
            },
          },
        },
      },
    },
  });

  if (!project) notFound();

  const submissions = project.invitees
    .filter((i) => i.submission)
    .map((i) => ({
      inviteeId: i.id,
      name: i.name2 ? `${i.name} / ${i.name2}` : i.name,
      language: i.language,
      manualStatus: i.manualStatus,
      completedAt: i.submission!.completedAt,
      submittedAt: i.submission!.submittedAt,
      blessingText: i.submission!.blessingText,
      blessingSignedBy: i.submission!.blessingSignedBy,
      additionalText: i.submission!.additionalText,
      photoId: i.submission!.mediaAssets[0]?.id ?? null,
      photoUrl: i.submission!.mediaAssets[0]?.url ?? null,
      answers: i.submission!.answers.map((a) => ({ questionId: a.questionId, text: a.text })),
    }))
    .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime());

  return (
    <main style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0 }}>
      <h1 style={{ fontSize: 24, margin: "0 0 4px" }}>כל הברכות</h1>
      <p style={{ color: "#666", marginBottom: 24 }}>
        {submissions.length} ברכות שנשלחו עד כה, ממוספרות לפי סדר ההגשה.
      </p>

      <BlessingsSummary
        projectId={project.id}
        defaultLanguage={project.defaultLanguage}
        questions={project.questions}
        submissions={submissions}
      />
    </main>
  );
}
