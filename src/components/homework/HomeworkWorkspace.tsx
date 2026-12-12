import type { ReactNode } from "react";
import "./homework.css";

export function HomeworkMasthead({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="hw-masthead">
      <div>
        <h1>{title}</h1>
        {description && <p className="hw-description">{description}</p>}
      </div>
      {action}
    </header>
  );
}
