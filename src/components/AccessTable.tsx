import { ACTIONS, type Action, type Requirement } from "@/lib/permissions";

const columns: { req: Requirement; label: string }[] = [
  { req: "none", label: "ログインなし" },
  { req: "login", label: "一般ユーザー" },
  { req: "creator", label: "クリエイター" },
];
const rank: Record<Requirement, number> = { none: 0, login: 1, creator: 2, admin: 3 };

/** できることの一覧。lib/permissions.ts の ACTIONS から生成 */
export function AccessTable() {
  const actions = (Object.keys(ACTIONS) as Action[]).filter((a) => a !== "admin");
  return (
    <table className="data-table access-table">
      <thead>
        <tr>
          <th>できること</th>
          {columns.map((c) => (
            <th key={c.req} className="center">
              {c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {actions.map((a) => (
          <tr key={a}>
            <td>{ACTIONS[a].label}</td>
            {columns.map((c) => (
              <td key={c.req} className="center">
                {rank[c.req] >= rank[ACTIONS[a].requires] ? <span className="ok">○</span> : <span className="muted">−</span>}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}
