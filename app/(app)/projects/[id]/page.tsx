import { ProjectDetail } from "@/components/project-detail";

export const metadata = { title: "Projeto" };

export default async function ProjectDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProjectDetail projectId={id} />;
}
