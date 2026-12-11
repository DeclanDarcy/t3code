export const THREAD_VISIBILITY_MENU_LABEL = "Thread visibility";

export function hiddenThreadsToggleLabel(hideTaggedThreads: boolean): string {
  return hideTaggedThreads ? "Show hidden threads" : "Hide tagged threads";
}
