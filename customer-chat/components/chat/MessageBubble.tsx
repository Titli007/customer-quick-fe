import MarkdownContent from "./MarkdownContent";
import type { ChatMessage } from "./types";

interface MessageBubbleProps {
  message: ChatMessage;
}

function formatPriceRange(
  currency: string,
  minPrice?: number | null,
  maxPrice?: number | null,
): string | null {
  if (minPrice == null) return null;
  if (maxPrice != null && maxPrice !== minPrice) {
    return `${currency} ${minPrice.toFixed(0)} - ${maxPrice.toFixed(0)}`;
  }
  return `${currency} ${minPrice.toFixed(0)}`;
}

export default function MessageBubble({ message }: MessageBubbleProps) {
  if (message.role === "system") {
    return (
      <div className="flex w-full justify-center">
        <span className="rounded-full bg-slate-200/70 px-3 py-1 text-[11px] font-medium text-slate-600">
          {message.content}
        </span>
      </div>
    );
  }

  const isUser = message.role === "user";
  const isAgent = message.role === "agent";
  const products = !isUser && message.products ? message.products : [];

  return (
    <div
      className={`flex w-full items-end gap-2.5 ${
        isUser ? "justify-end" : "justify-start"
      }`}
    >
      {!isUser && (
        <div
          aria-hidden="true"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white shadow-sm ${
            isAgent ? "bg-violet-600" : "bg-indigo-600"
          }`}
        >
          {isAgent ? "AG" : "CQ"}
        </div>
      )}

      <div
        className={`flex max-w-[85%] flex-col sm:max-w-[78%] ${
          isUser ? "items-end" : "items-start"
        }`}
      >
        <div
          className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-sm ${
            isUser
              ? "rounded-br-md bg-indigo-600 text-white"
              : "rounded-bl-md border border-slate-200 bg-white text-slate-800"
          }`}
        >
          {isUser ? (
            <p className="whitespace-pre-wrap break-words">{message.content}</p>
          ) : (
            <MarkdownContent content={message.content} />
          )}
        </div>

        {products.length > 0 && (
          <div className="mt-2 grid w-full grid-cols-1 gap-2 sm:grid-cols-2">
            {products.map((product) => {
              const priceLabel = formatPriceRange(
                product.currency_code || "INR",
                product.min_price,
                product.max_price,
              );

              return (
                <div
                  key={product.product_id}
                  className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm"
                >
                  {product.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={product.image_url}
                      alt={product.title}
                      className="h-14 w-14 shrink-0 rounded-lg border border-slate-100 object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-slate-900">
                      {product.title}
                    </p>
                    {priceLabel && (
                      <p className="mt-0.5 text-xs font-medium text-indigo-600">
                        {priceLabel}
                      </p>
                    )}
                    {product.online_store_url && (
                      <a
                        href={product.online_store_url}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-block text-[11px] font-medium text-slate-500 underline hover:text-indigo-600"
                      >
                        View product
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <span className="mt-1 px-1 text-[11px] text-slate-400">
          {isUser ? "You" : isAgent ? "Support agent" : "Assistant"} •{" "}
          {message.timestamp}
        </span>
      </div>
    </div>
  );
}
