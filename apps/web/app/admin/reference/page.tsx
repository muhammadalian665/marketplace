"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { HStack, VStack } from "@astryxdesign/core/Layout";
import { List, ListItem } from "@astryxdesign/core/List";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { Heading, Text } from "@astryxdesign/core/Text";
import { TextInput } from "@astryxdesign/core/TextInput";
import { api, type AdminReferenceItem, type ReferenceKind } from "@/lib/api";
import { describeError, FormMessage } from "@/components/form";

const KINDS: { kind: ReferenceKind; label: string }[] = [
  { kind: "styles", label: "Styles" },
  { kind: "genres", label: "Genres" },
  { kind: "age-groups", label: "Age groups" },
];

/** FR-ADMIN-02: add, rename and retire styles, genres and age groups; retired items stay on existing records. */
export default function ReferencePage() {
  const [kind, setKind] = useState<ReferenceKind>("styles");
  const [items, setItems] = useState<AdminReferenceItem[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => api.admin.reference(kind).then((r) => setItems(r.items), (e) => setError(describeError(e).message)), [kind]);
  useEffect(() => void load(), [load]);

  async function run(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (e) {
      setError(describeError(e).message);
    }
  }
  const add = (e: FormEvent) => {
    e.preventDefault();
    if (name.trim()) void run(async () => { await api.admin.addReference(kind, name.trim()); setName(""); });
  };

  return (
    <VStack gap={6}>
      <Heading level={1}>Reference data</Heading>
      <TabList value={kind} onChange={(v) => setKind(v as ReferenceKind)}>
        {KINDS.map((k) => <Tab key={k.kind} value={k.kind} label={k.label} />)}
      </TabList>
      <form onSubmit={add}>
        <HStack gap={2} vAlign="end">
          <TextInput label="New item" value={name} onChange={setName} width={280} />
          <Button label="Add" variant="primary" type="submit" />
        </HStack>
      </form>
      <FormMessage error={error} />
      <Card padding={2}>
        <List>
          {items.map((i) => (
            <ListItem
              key={i.id}
              label={<Text weight="bold" color={i.active ? undefined : "secondary"}>{i.name}{i.active ? "" : " (retired)"}</Text>}
              description={i.slug}
              endContent={
                <HStack gap={2}>
                  <Button label={`Rename ${i.name}`} size="sm" variant="ghost" onClick={() => { const n = window.prompt("New name", i.name)?.trim(); if (n) void run(() => api.admin.updateReference(kind, i.id, { name: n })); }}>Rename</Button>
                  <Button label={i.active ? `Retire ${i.name}` : `Restore ${i.name}`} size="sm" variant="ghost" onClick={() => run(() => api.admin.updateReference(kind, i.id, { active: !i.active }))}>
                    {i.active ? "Retire" : "Restore"}
                  </Button>
                </HStack>
              }
            />
          ))}
        </List>
      </Card>
    </VStack>
  );
}
