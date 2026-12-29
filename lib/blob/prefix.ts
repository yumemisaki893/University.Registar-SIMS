/** Actor-scoped blob pathname prefix: ids/{actorId}/{templateId}/{studentId}/ */
export function idBlobPrefix(actorId: string, templateId: string, studentId: string): string {
  return `ids/${actorId}/${templateId}/${studentId}/`;
}
