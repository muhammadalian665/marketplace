"use client";

import { use, useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ChatComposer, ChatMessage, ChatMessageBubble, ChatMessageList, ChatSystemMessage } from "@astryxdesign/core/Chat";
import { HStack, StackItem, VStack } from "@astryxdesign/core/Layout";
import { Link } from "@astryxdesign/core/Link";
import { Heading, Text } from "@astryxdesign/core/Text";
import { Token } from "@astryxdesign/core/Token";
import { api, type Conversation, type Message } from "@/lib/api";
import { useMessageStream } from "@/lib/use-message-stream";
import { CANDIDACY_STATUS } from "@/lib/project-labels";
import { describeError, FormMessage } from "@/components/form";
import { ReportButton } from "@/components/report-button";
import { AttachmentImage, AttachmentPicker } from "@/components/message-attachments";

const time = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** UC-11: one conversation, live (FR-MSG-03), oldest at the top; reading it moves the private read position (FR-MSG-06). */
export default function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [older, setOlder] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per draft, so a retried send after a network error is not saved twice.
  const pendingKey = useRef<string | null>(null);

  const markRead = useCallback((list: Message[]) => {
    const last = list[list.length - 1];
    if (last) void api.markRead(id, last.id).catch(() => undefined);
  }, [id]);

  const refresh = useCallback(async () => {
    try {
      const [c, page] = await Promise.all([api.conversation(id), api.messages(id)]);
      const list = [...page.items].reverse();
      setConversation(c);
      setMessages(list);
      setOlder(page.nextCursor);
      markRead(list);
    } catch (e) {
      setError(describeError(e).message);
    }
  }, [id, markRead]);
  useEffect(() => void refresh(), [refresh]);

  useMessageStream((m) => {
    if (m.conversationId !== id) return;
    setMessages((prev) => {
      if (prev.some((x) => x.id === m.id)) return prev;
      const list = [...prev, m];
      markRead(list);
      return list;
    });
    // The other side's message may change what we can do (D-20).
    if (conversation && m.senderId === conversation.otherParty.userId && !conversation.canSend) void api.conversation(id).then(setConversation);
  });

  async function loadOlder() {
    if (!older) return;
    const page = await api.messages(id, older);
    setMessages((prev) => [...[...page.items].reverse(), ...prev]);
    setOlder(page.nextCursor);
  }

  async function submit(value: string) {
    const body = value.trim();
    if ((!body && attachments.length === 0) || sending) return;
    pendingKey.current ??= crypto.randomUUID();
    setSending(true);
    setError(null);
    try {
      const m = await api.sendMessage(id, body, pendingKey.current, attachments);
      pendingKey.current = null;
      setDraft("");
      setAttachments([]);
      setMessages((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      setConversation(await api.conversation(id));
    } catch (e) {
      setError(describeError(e).message);
    } finally {
      setSending(false);
    }
  }

  async function toggleMute() {
    if (!conversation) return;
    setError(null);
    try {
      await api.mute(id, !conversation.muted);
      setConversation(await api.conversation(id));
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  async function toggleBlock() {
    if (!conversation) return;
    const { userId, name } = conversation.otherParty;
    if (!conversation.blocked && !window.confirm(`Block ${name}? They can no longer message or invite you. You can unblock them later.`)) return;
    setError(null);
    try {
      await (conversation.blocked ? api.unblockAuthor(userId) : api.blockAuthor(userId));
      setConversation(await api.conversation(id));
    } catch (e) {
      setError(describeError(e).message);
    }
  }

  if (!conversation) return error ? <FormMessage error={error} /> : <Text role="status">Loading…</Text>;
  const status = CANDIDACY_STATUS[conversation.candidacyStatus];

  return (
    <VStack gap={4}>
      <HStack gap={3} vAlign="center" wrap="wrap">
        <StackItem size="fill">
          <VStack gap={1}>
            <Link href="/messages">All messages</Link>
            <Heading level={1}>{conversation.otherParty.name}</Heading>
            <HStack gap={2} vAlign="center" wrap="wrap">
              <Link href={`/projects/${conversation.projectId}`}>{conversation.projectTitle}</Link>
              <Token label={status.label} size="sm" color={status.color} />
            </HStack>
          </VStack>
        </StackItem>
        <HStack gap={2}>
          <Button label={conversation.muted ? "Unmute" : "Mute"} variant="secondary" size="sm" onClick={toggleMute} />
          {conversation.me === "ILLUSTRATOR" && (
            <Button label={conversation.blocked ? `Unblock ${conversation.otherParty.name}` : `Block ${conversation.otherParty.name}`} variant="ghost" size="sm" onClick={toggleBlock} />
          )}
        </HStack>
      </HStack>
      <Card padding={4}>
        <VStack gap={3}>
          <VStack height="55vh">
            <ChatMessageList scrollToTopAction={older ? loadOlder : undefined} emptyState={<Text color="secondary">No messages yet. Say hello!</Text>}>
              {older && (
                <ChatSystemMessage>
                  <Button label="Show earlier messages" variant="ghost" size="sm" onClick={loadOlder} />
                </ChatSystemMessage>
              )}
              {messages.map((m) => {
                const mine = m.senderId !== conversation.otherParty.userId;
                return (
                  <ChatMessage key={m.id} sender={mine ? "user" : "assistant"} name={mine ? "You" : conversation.otherParty.name} metadata={time(m.createdAt)}>
                    <ChatMessageBubble>
                      {m.body && <Text style={{ whiteSpace: "pre-wrap" }}>{m.body}</Text>}
                      {m.attachments.length > 0 && (
                        <HStack gap={2} wrap="wrap">
                          {m.attachments.map((a) => <AttachmentImage key={a.id} id={a.id} name={a.fileName} />)}
                        </HStack>
                      )}
                    </ChatMessageBubble>
                    {!mine && <ReportButton targetType="MESSAGE" targetId={m.id} what={`message from ${conversation.otherParty.name}`} />}
                  </ChatMessage>
                );
              })}
              {conversation.blocked && <ChatSystemMessage variant="divider">{conversation.me === "ILLUSTRATOR" ? "You blocked this author." : "Messages can't be sent in this conversation."}</ChatSystemMessage>}
              {conversation.readOnly && (
                <ChatSystemMessage variant="divider">This conversation is closed. Messages are kept, but no new ones can be sent.</ChatSystemMessage>
              )}
            </ChatMessageList>
          </VStack>
          <FormMessage error={error} />
          {!conversation.readOnly && !conversation.blocked &&
            (conversation.canSend ? (
              <VStack gap={2}>
              <AttachmentPicker ids={attachments} onChange={setAttachments} disabled={sending} />
              <ChatComposer value={draft} onChange={setDraft} onSubmit={submit} isDisabled={sending} placeholder={`Message ${conversation.otherParty.name}…`} />
              </VStack>
            ) : (
              <Text color="secondary" role="status">You can write again once {conversation.otherParty.name} replies to your invitation.</Text>
            ))}
        </VStack>
      </Card>
    </VStack>
  );
}
