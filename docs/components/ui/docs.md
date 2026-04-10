# UI Documentation

## app/components/ui
- **Description**: The core "Atomic" building blocks of the application. These are highly reusable, standardized components (like buttons, inputs, and dialogs) that ensure a consistent look and feel throughout the platform.
- **Subfolders**: None
- **Files**:
  - **button.tsx**
    - **Purpose**: A versatile button component that supports multiple sizes, colors, and interactive states.
    - **Key Logic**: Uses `class-variance-authority` (CVA) to define "Variants" (e.g., `primary`, `destructive`, `ghost`). This allows developers to change the button style by simply passing a prop, rather than writing custom CSS.
    - **Code Snippet**:
      ```tsx
      // Defining variants with CVA
      const buttonVariants = cva(
        "inline-flex items-center justify-center rounded-md font-medium transition-colors",
        {
          variants: {
            variant: {
              default: "bg-primary text-primary-foreground shadow",
              destructive: "bg-destructive text-destructive-foreground",
              outline: "border border-input bg-transparent",
            },
            size: {
              default: "h-9 px-4 py-2",
              sm: "h-8 rounded-md px-3",
              lg: "h-10 rounded-md px-8",
            },
          },
        }
      );
      ```
    - **APIs Used**: **class-variance-authority**, **Radix Slot**, **Tailwind CSS**

  - **dialog.tsx**
    - **Purpose**: High-quality pop-out modals and overlays.
    - **Key Logic**: Built on top of **Radix UI**, which ensures superior accessibility (keyboard navigation, focus trapping) out of the box.
    - **APIs Used**: **Radix UI Dialog**
