// Plain links, no styling, no active-link highlighting - "boring and
// clear." Included explicitly at the top of each authenticated page's
// JSX rather than injected globally via layout.tsx, so /login, /signup,
// /accept-invite stay exactly as minimal as they are today.
export function TeamNav() {
  return (
    <nav>
      <a href="/org">Team</a> | <a href="/agents">Agents</a> | <a href="/chat">Chat</a> |{" "}
      <a href="/memory">Memory</a> | <a href="/activity">Activity</a> |{" "}
      <a href="/approvals">Approvals</a>
    </nav>
  );
}
