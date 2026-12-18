/** Progress of an application (backend `Readme.status`), in the order of the status control. */
export const APPLICATION_STATUSES = ["draft", "sent", "interview", "closed"] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
