"use client";

import { Star } from "@phosphor-icons/react/ssr";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef } from "react";

import { useToast } from "@/components/ui/toast";
import { setListingFeatured } from "@/lib/actions/admin";
import { cn } from "@/lib/cn";

export function FeaturedToggle({ id, title, featured }: { id: string; title: string; featured: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [state, action, pending] = useActionState(setListingFeatured, null);
  const reported = useRef(state);

  useEffect(() => {
    if (!state || state === reported.current) return;
    reported.current = state;
    if (state.ok) {
      toast({ title: state.data.featured ? "Added to the front page." : "Taken off the front page.", tone: "positive" });
      router.refresh();
      return;
    }
    toast({ title: state.formError ?? "That listing could not be updated.", tone: "danger" });
  }, [state, toast, router]);

  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="featured" value={featured ? "false" : "true"} />
      <button
        type="submit"
        disabled={pending}
        aria-pressed={featured}
        aria-label={featured ? `Remove ${title} from the front page` : `Feature ${title} on the front page`}
        className={cn(
          "inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 font-mono text-[0.6875rem] uppercase ring-1 ring-inset transition-colors duration-300 ease-settle disabled:opacity-45",
          featured ? "bg-accent text-ink ring-ink hover:bg-[#ff6e3a]" : "bg-paper-raised text-ink-soft ring-ink/15 hover:text-ink hover:ring-ink/60",
        )}
      >
        <Star aria-hidden size={13} weight={featured ? "fill" : "bold"} />
        {pending ? "Saving…" : featured ? "Featured" : "Feature"}
      </button>
    </form>
  );
}
