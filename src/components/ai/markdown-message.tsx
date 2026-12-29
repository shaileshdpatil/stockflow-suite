"use client";

import { Children, Fragment, type ReactNode } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import styles from "@/app/assistant/assistant.module.scss";

const ORDER_NUMBER_REGEX = /(\bORD-[A-Z0-9-]+\b)/g;

function linkifyOrderNumbers(children: ReactNode): ReactNode {
  return Children.map(children, (child) => {
    if (typeof child !== "string") {
      return child;
    }

    const parts = child.split(ORDER_NUMBER_REGEX);
    if (parts.length === 1) {
      return child;
    }

    return parts.map((part, idx) => {
      if (/^ORD-[A-Z0-9-]+$/.test(part)) {
        return (
          <Link
            key={idx}
            href={`/orders?search=${encodeURIComponent(part)}`}
            className={styles.mdLink}
          >
            {part}
          </Link>
        );
      }
      return <Fragment key={idx}>{part}</Fragment>;
    });
  });
}

export function MarkdownMessage({ content }: { content: string }) {
  return (
    <div className={styles.mdRoot}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        skipHtml
        components={{
          table: ({ children }) => (
            <div className={styles.mdTableWrap}>
              <table
                className={styles.mdTable}
                ref={(el) => {
                  if (!el) return;
                  const headers = Array.from(el.querySelectorAll("thead th")).map(
                    (th) => th.textContent?.trim() ?? ""
                  );
                  for (const row of el.querySelectorAll("tbody tr")) {
                    const cells = row.querySelectorAll("td");
                    cells.forEach((td, idx) => {
                      if (headers[idx]) {
                        td.setAttribute("data-label", headers[idx]);
                      }
                      if (idx === 0) {
                        td.setAttribute("data-primary", "true");
                      }
                    });
                  }
                }}
              >
                {children}
              </table>
            </div>
          ),
          td: ({ children }) => <td>{linkifyOrderNumbers(children)}</td>,
          a: ({ href, children }) => {
            if (href && href.startsWith("/")) {
              return (
                <Link href={href} className={styles.mdLink}>
                  {children}
                </Link>
              );
            }
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className={styles.mdLink}
              >
                {children}
              </a>
            );
          },
          code: ({ children }) => (
            <code className={styles.inlineCode}>{children}</code>
          ),
          ul: ({ children }) => <ul className={styles.mdList}>{children}</ul>,
          ol: ({ children }) => (
            <ol className={styles.mdOrderedList}>{children}</ol>
          ),
          p: ({ children }) => (
            <p className={styles.mdParagraph}>{linkifyOrderNumbers(children)}</p>
          ),
          li: ({ children }) => <li>{linkifyOrderNumbers(children)}</li>,
          h1: ({ children }) => <h4 className={styles.mdHeading}>{children}</h4>,
          h2: ({ children }) => <h4 className={styles.mdHeading}>{children}</h4>,
          h3: ({ children }) => <h4 className={styles.mdHeading}>{children}</h4>,
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
