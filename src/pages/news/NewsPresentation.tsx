import { useState } from "react";
import { format } from "date-fns";

export function newsDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : format(date, "d MMM yyyy");
}

export function headlineClass(title: string) {
  return /[\u1000-\u109F\uAA60-\uAA7F]/.test(title) ? "news-headline news-myanmar" : "news-headline";
}

export function NewsImage({ src, priority = false }: { src: string | null; priority?: boolean }) {
  const [failed, setFailed] = useState(false);
  const [small, setSmall] = useState(false);
  if (!src || failed || !/^https?:\/\//i.test(src)) return null;
  return (
    <div className={small ? "news-image is-thumbnail" : "news-image"}>
      <img
        src={src.replace(/^http:/i, "https:")}
        alt=""
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : "auto"}
        decoding="async"
        referrerPolicy="no-referrer"
        onLoad={event => setSmall(event.currentTarget.naturalWidth < 440)}
        onError={() => setFailed(true)}
      />
    </div>
  );
}
