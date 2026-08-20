import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getDemoMessages } from '@/lib/auth/demo-mailbox';

export const metadata = { title: 'Demo messages' };

export default function DemoMessagesPage() {
  if (process.env.DEMO_MODE !== 'true') notFound();
  const messages = getDemoMessages();
  return (
    <main className="mx-auto max-w-2xl p-8">
      <h1 className="text-2xl font-bold">Local demo messages</h1>
      <p className="mt-2 text-sm text-muted">
        Account action links are available only in demo mode.
      </p>
      <div className="mt-6 space-y-3">
        {messages.length ? (
          messages.map((message) => (
            <article
              key={`${message.to}-${message.createdAt.toISOString()}`}
              className="rounded-lg border p-4"
            >
              <p className="font-semibold">{message.subject}</p>
              <p className="mt-1 text-sm text-muted">To: {message.to}</p>
              <Link
                className="mt-3 inline-block text-sm font-semibold text-brand hover:underline"
                href={message.actionUrl}
              >
                {message.actionLabel}
              </Link>
            </article>
          ))
        ) : (
          <p className="text-sm text-muted">No demo messages yet.</p>
        )}
      </div>
    </main>
  );
}
