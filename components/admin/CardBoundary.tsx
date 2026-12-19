import { Suspense, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import FailedCard from "@/components/admin/FailedCard";
import { routeContext } from "@/lib/errors";
import { recordError } from "@/lib/services/errors";

interface LoadProps {
  title: string;
  /** Completes "Couldn't load ...". */
  subject: string;
  /** Route of the page, such as "/admin/drivers", for the error counts. */
  route: string;
  /** Loads the data and returns the cards. */
  load: () => Promise<ReactNode>;
}

async function LoadedCards({ title, subject, route, load }: LoadProps) {
  try {
    return await load();
  } catch (err) {
    unstable_rethrow(err);
    console.error(err);
    await recordError(routeContext("render", route), err);
  }
  return <FailedCard title={title} subject={subject} />;
}

interface CardBoundaryProps extends LoadProps {
  skeleton: ReactNode;
  className: string;
}

/** Loads its cards on their own, so one failed query doesn't take down the page. */
export default function CardBoundary({ skeleton, className, ...props }: CardBoundaryProps) {
  return (
    <div className={`grid min-w-0 ${className}`}>
      <Suspense fallback={skeleton}>
        <LoadedCards {...props} />
      </Suspense>
    </div>
  );
}
