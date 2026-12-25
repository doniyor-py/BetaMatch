// The box for questions and chat is in <Conversation>. These let buttons elsewhere
// on the page, like in the turn panel, take the player to it.
export const QUESTION_BOX_ID = "question";
export const ASK_BUTTON_ID = "ask-mode";

export function startQuestion() {
  document.getElementById(ASK_BUTTON_ID)?.click(); // it may still be set to chat
  document.getElementById(QUESTION_BOX_ID)?.focus();
}
