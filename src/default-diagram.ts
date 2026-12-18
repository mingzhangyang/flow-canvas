// The diagram a first visit opens with. Templates are a lazy chunk
// (templates/library.ts); this one small diagram stays in the entry.
export const DEFAULT_DIAGRAM = `graph TD
    A[Start] --> B{Is it raining?}
    B -- Yes --> C[Take Umbrella]
    B -- No --> D[Take Sunglasses]
    C --> E[Go Outside]
    D --> E
    `;
