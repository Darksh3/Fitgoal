"use server"

import { isAdminRequest } from "@/lib/adminServerVerify"

// The production quiz is code-defined. Legacy version editing is disabled until
// the versioned editor is connected and validated end to end.
export async function createQuiz(name: string) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function getQuizForEditing(versionId: string) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function addNodeToQuiz(versionId: string, nodeData: any) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function updateNodeInQuiz(versionId: string, nodeId: string, updates: any) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function addEdgeToQuiz(versionId: string, edgeData: any) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function updateEdgeInQuiz(versionId: string, edgeId: string, updates: any) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function publishQuiz(versionId: string) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function getPublishedQuiz(quizName: string) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function startQuizRun(versionId: string, userId: string, email: string) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function submitQuizResponse(runId: string, nodeId: string, response: any) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

export async function finishQuizRun(runId: string) {
  if (!(await isAdminRequest())) return { success: false, error: "Não autorizado" }
  return { success: false, error: "Editor de versões ainda não conectado ao quiz ativo." }
}

