"use client";

import { useState, type FormEvent } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { api, type AdminUser } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

/** FR-ADMIN-03: find users by name or email; suspend or reinstate them (FR-MOD-04). */
export default function UsersPage() {
  const [q, setQ] = useState("");
  const [items, setItems] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const search = async (e?: FormEvent) => {
    e?.preventDefault();
    setError(null);
    try {
      setItems((await api.admin.users(q.trim())).items);
    } catch (err) {
      setError(describeError(err).message);
    }
  };

  async function toggle(u: AdminUser) {
    const suspended = u.status !== "SUSPENDED";
    const reason = window.prompt(suspended ? `Why suspend ${u.displayName}?` : `Why reinstate ${u.displayName}?`)?.trim();
    if (!reason) return;
    try {
      await api.admin.suspend(u.id, suspended, reason);
      await search();
    } catch (err) {
      setError(describeError(err).message);
    }
  }

  return (
    <VStack gap={6}>
      <Heading level={1}>Users</Heading>
      <form onSubmit={search} role="search">
        <TextInput label="Name or email" value={q} onChange={setQ} placeholder="Search, then Enter" startIcon="search" width={320} />
      </form>
      <FormMessage error={error} />
      {items && items.length === 0 && <Text>No users match.</Text>}
      {items && items.length > 0 && (
        <Card padding={2}>
          <List>
            {items.map((u) => (
              <ListItem
                key={u.id}
                label={<Text weight="bold">{u.displayName}</Text>}
                description={`${u.email} · ${u.role.toLowerCase()} · joined ${new Date(u.createdAt).toLocaleDateString("en-GB")}${u.reviewStatus ? ` · review ${u.reviewStatus.toLowerCase().replace("_", " ")}` : ""}`}
                endContent={
                  u.role === "ADMINISTRATOR" ? undefined : (
                    <>
                      {u.status !== "ACTIVE" && <Badge variant="warning" label={u.status.toLowerCase()} />}
                      <Button label={u.status === "SUSPENDED" ? `Reinstate ${u.displayName}` : `Suspend ${u.displayName}`} size="sm" variant="ghost" onClick={() => toggle(u)}>
                        {u.status === "SUSPENDED" ? "Reinstate" : "Suspend"}
                      </Button>
                    </>
                  )
                }
              />
            ))}
          </List>
        </Card>
      )}
    </VStack>
  );
}
