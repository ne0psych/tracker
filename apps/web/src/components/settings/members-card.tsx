/** Owner's member management — invites, member list, removal (data wipe). */

import { useCallback, useEffect, useState, type JSX } from "react";
import { Plus, Trash2, UserX } from "lucide-react";
import { useIdentity } from "../../state/identity.js";
import { Badge } from "../../ui/badge.js";
import { Button } from "../../ui/button.js";
import { Card, CardContent } from "../../ui/card.js";
import { Callout } from "../../ui/misc.js";

interface MemberRow {
  userId: string;
  name: string;
  role: string;
  joinedAt: number;
  isSelf: boolean;
}
interface InviteRow {
  code: string;
  created_at: number;
  expires_at: number;
  used_by: string | null;
}

export function MembersCard(): JSX.Element {
  const identity = useIdentity();
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/__gate/members");
      if (!res.ok) return;
      const data = await res.json() as { members: MemberRow[]; invites: InviteRow[] };
      setMembers(data.members);
      setInvites(data.invites);
    } catch { /* offline — non-fatal */ }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function createInvite() {
    setErr(null);
    setMsg(null);
    try {
      const res = await fetch("/__gate/invites", { method: "POST" });
      const data = await res.json() as { code?: string; error?: string };
      if (data.code) {
        setNewCode(data.code);
        refresh();
      } else {
        setErr(data.error === "member_limit" ? "Member limit reached (4 members max)." : data.error ?? "failed");
      }
    } catch {
      setErr("network error");
    }
  }

  async function removeMember(userId: string) {
    setErr(null);
    try {
      const res = await fetch("/__gate/members/remove", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId }),
      });
      if (res.ok) {
        setMsg("Member removed — their sessions and synced server data were deleted. Their browser keeps only its own local data.");
        refresh();
      } else {
        setErr("failed to remove");
      }
    } catch {
      setErr("network error");
    }
    setRemoving(null);
  }

  if (identity.role !== "owner") return <></>;

  return (
    <Card>
      <CardContent className="grid gap-4 p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Members</p>
            <p className="text-xs text-muted-foreground">
              Invite up to 4 people. Each gets their own private tracker — your data and the bounty module stay yours.
            </p>
          </div>
          <Button size="sm" onClick={createInvite}><Plus className="size-4" /> Invite</Button>
        </div>

        {newCode && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4">
            <p className="text-xs font-medium text-muted-foreground">Share this single-use code (expires in 24h):</p>
            <p className="mt-1 select-all font-mono text-lg font-bold text-primary">{newCode}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              They open the site → "Have an invite code?" → enter the code, their name and a passphrase.
            </p>
            <Button variant="ghost" size="sm" onClick={() => setNewCode(null)}>Done</Button>
          </div>
        )}

        {msg && <Callout tone="info">{msg}</Callout>}
        {err && <Callout tone="destructive">{err}</Callout>}

        <div className="overflow-hidden rounded-xl border border-border">
          {members.map((m) => (
            <div key={m.userId} className="flex items-start justify-between gap-3 border-b border-border px-3 py-3 last:border-0 sm:items-center">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-1.5 break-words text-sm font-medium">
                  <span className="min-w-0">{m.name}</span>
                  {m.role === "owner" ? <Badge variant="primary">owner</Badge> : <Badge variant="outline">member</Badge>}
                  {m.isSelf && <Badge variant="success">you</Badge>}
                </p>
                <p className="font-mono text-xs text-muted-foreground">joined {new Date(m.joinedAt).toLocaleDateString()}</p>
              </div>
              {!m.isSelf && m.role !== "owner" && (
                <Button variant="ghost" size="sm" onClick={() => setRemoving(m.userId)}>
                  <UserX className="size-4" /> Remove
                </Button>
              )}
            </div>
          ))}
        </div>

        {invites.filter((i) => !i.used_by && i.expires_at > Date.now()).length > 0 && (
          <div className="overflow-hidden rounded-xl border border-border">
            <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Open invites</p>
            {invites.filter((i) => !i.used_by && i.expires_at > Date.now()).map((i) => (
              <div key={i.code} className="flex items-center justify-between gap-3 border-t border-border px-3 py-2">
                <span className="select-all font-mono text-sm">{i.code}</span>
                <span className="text-xs text-muted-foreground">expires {new Date(i.expires_at).toLocaleTimeString()}</span>
                <Button variant="ghost" size="icon" aria-label={`Revoke invite ${i.code}`}
                  onClick={async () => {
                    await fetch("/__gate/invites/remove", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ code: i.code }),
                    });
                    refresh();
                  }}>
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>
        )}

        {removing && (
          <Callout tone="warning">
            Remove <span className="font-semibold">{members.find((m) => m.userId === removing)?.name}</span>? Their
            sessions and server-side synced data will be deleted. This cannot be undone.
            <div className="mt-2 flex gap-2">
              <Button variant="destructive" size="sm" onClick={() => removing && removeMember(removing)}>Remove member</Button>
              <Button variant="secondary" size="sm" onClick={() => setRemoving(null)}>Cancel</Button>
            </div>
          </Callout>
        )}
      </CardContent>
    </Card>
  );
}
