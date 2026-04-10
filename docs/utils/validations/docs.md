# Validations Documentation

## app/utils/validations
- **Description**: This folder is the **"Gatekeeper"** for all incoming data. It uses strict rules to ensure that the information we get from the API (like market titles, volumes, and prices) is exactly what we expect. If the data is broken or missing something important, these tools catch it before it can cause a crash on the website.
- **Subfolders**: None
- **Files**:
  - **market.ts**
    - **Purpose**: Defines the strict "Rules of Engagement" for Market and Outcome data.
    - **Key Logic**: 
        1. **Schema Definition**: Uses **Zod** to create a checklist for every field (e.g., "id must be a string", "price must be between 0 and 1").
        2. **Automatic Checking**: When the app receives data, it runs it through this schema. If it passes, the data is safe to use.
    - **Code Snippet**:
      ```typescript
      // Ensuring market data is safe and accurate
      export const marketSchema = z.object({
          id: z.string(),
          title: z.string(),
          price: z.number().min(0).max(1),
          outcomes: z.array(outcomeSchema),
          active: z.boolean(),
      });
      ```
    - **APIs Used**: **Zod (Validation Library)**
