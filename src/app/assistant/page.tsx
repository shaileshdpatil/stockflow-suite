import { AssistantChat } from "@/components/ai/assistant-chat";
import { requireRole } from "@/lib/auth-guard";
import styles from "@/app/assistant/assistant.module.scss";

export default async function AssistantPage() {
  const user = await requireRole("ADMIN", "SALES", "WAREHOUSE");

  return (
    <>
      <div className={styles.pageHeader}>
        <h2>AI Assistant</h2>
        <p>
          Read-only insights from your company&apos;s live inventory and orders
        </p>
      </div>
      <AssistantChat companyId={user.companyId} userId={user.userId} />
    </>
  );
}
