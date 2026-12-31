import { processApplicationTask } from "@/application/process-application-task";
import { authenticated } from "@/infrastructure/api";

export const POST = authenticated(async (req, user) => {
  if (req.headers.has("authorization")) return Response.json({ error: "请在网页端确认发送" }, { status: 403 });
  let taskId = "";
  try {
    const body = await req.json();
    if (body?.confirmed !== true)
      return Response.json({ error: "请先确认收件人和附件" }, { status: 400 });
    taskId = typeof body?.id === "string" ? body.id.trim() : "";
  } catch {
    taskId = "";
  }
  if (!taskId) return Response.json({ error: "缺少投递任务编号" }, { status: 400 });

  const result = await processApplicationTask(user, taskId);
  const { httpStatus, ...body } = result;
  return Response.json(body, { status: httpStatus || 200 });
});
