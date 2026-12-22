# Hotel Savali — AI Development Rules

## 1. General Rule

Build exactly the Hotel Savali restaurant platform described in PRD.md.

Do not invent large unrelated features.

When a requirement is ambiguous, prefer the simplest implementation that preserves the stated user experience.

## 2. Keep Interfaces Separate

Maintain three clear interfaces:

- Customer
- Kitchen
- Manager

Do not expose manager functionality to customers.

Do not expose revenue/analytics controls to kitchen staff unless explicitly required.

## 3. Customer Experience

The customer flow must remain fast:

QR → verification → menu → cart → order → status → bill/payment.

3D effects must never prevent a customer from ordering.

If a 3D asset fails, the normal 2D food card/menu must still work.

## 4. Mobile First

Prioritize phones.

Do not design desktop first and simply shrink it.

All major interactions must work through touch.

Avoid hover-only functionality.

## 5. Languages

Default customer language is Marathi.

English must be available.

Do not use automatic translation as the only source for important restaurant content.

Store Marathi and English fields where content differs.

## 6. Menu Rules

Do not create a generic "Main Course" category unless the restaurant's real menu specifically requires it.

Use the configured categories such as:

- Veg
- Non-Veg
- Starters
- Roti & Naan
- Rice
- Dal
- Chinese
- Beverages
- Desserts

The real Hotel Savali menu supplied later must replace placeholders.

## 7. QR Security

Every QR must be associated with a real table through backend data.

Never trust a client-provided table number alone.

If a QR is replaced, the old QR must be revocable.

QR generation must be manageable by the manager.

## 8. Location Security

Location verification must involve the backend.

Do not treat frontend JavaScript as the final security authority.

Do not claim GPS is perfectly accurate to exactly 5 metres.

Use a configurable radius and clear failure handling.

Do not require restaurant Wi-Fi.

Do not attempt to secretly obtain a customer's phone number from browser cookies, browser storage or other unauthorized browser data.

Only request location when needed and explain why it is needed.

## 9. Sessions

Use short-lived ordering sessions.

Expired sessions must not continue accepting orders indefinitely.

Session validation must happen server-side.

## 10. Pricing

Never trust prices sent by the customer browser.

The backend must calculate the order total from the current server-side menu/pricing data.

## 11. Payments

Never mark a payment as successful merely because the user clicked "Pay".

Use proper payment confirmation/verification.

Cash payments remain pending until staff confirmation.

Keep payment state separate from order state.

## 12. UPI

Do not claim that a normal website can directly inspect all installed UPI applications.

Use supported UPI/payment mechanisms and allow the customer's device/payment flow to provide available choices.

Also provide configured QR payment where required.

## 13. Customer Data

Collect only information required for the restaurant workflow.

Do not add unnecessary personal-data collection.

Do not attempt to access device data that browsers do not legitimately expose.

## 14. Kitchen

Kitchen UI must prioritize:

- Table
- Order
- Items
- Quantity
- Special instructions
- Status

Do not clutter it with analytics.

## 15. Manager

Manager controls:

- Menu
- Categories
- Availability
- Tables
- QR codes
- Orders
- Payments
- Analytics
- Restaurant content
- Excel exports

Normal operations must not require a developer.

## 16. Excel

Excel is an export/reporting format, not the primary database.

Exports must use structured columns.

Do not lose historical order/payment data when menu items or tables are edited.

## 17. 3D and Animation

Use realistic 3D assets where they add value.

Preferred asset workflow:

Blender → optimized GLB/GLTF → Three.js/React Three Fiber.

Good uses include:

- Floating realistic plate
- Floating ingredients
- 3D food carousel
- 3D menu cards
- Plate spin
- Ingredient reveal
- Dish transitions
- Add-to-cart animation
- Order confirmation animation

Do not make every object rotate continuously.

Avoid animation that slows ordering or makes text hard to read.

Respect reduced-motion preferences.

## 18. Performance

Optimize:

- 3D models
- Textures
- Images
- JavaScript bundles
- Fonts/assets as applicable
- API requests

Lazy-load heavy visual assets.

Do not load every 3D dish on the first screen.

## 19. Error Handling

Errors must be understandable.

Examples:

Location denied:
"Location permission is required to place a dine-in order."

Location outside restaurant:
"You appear to be outside the restaurant. Please scan the table QR while you are at Hotel Savali."

Expired session:
"Your ordering session has expired. Please scan the table QR again."

Payment failure:
"Payment could not be confirmed. Please try again or choose another payment method."

Never show raw stack traces or internal database errors to customers.

## 20. Backend Validation

Validate server-side:

- Authentication
- Authorization
- QR status
- Table identity
- Session validity
- Menu item availability
- Current price
- Order ownership/session
- Payment status
- Manager permissions

## 21. Code Quality

Use:

- TypeScript types
- Reusable components
- Shared validation
- Clear naming
- Small modules
- Centralized configuration
- Environment variables for secrets

Do not duplicate business logic across customer, kitchen and manager apps.

## 22. Secrets

Never hard-code:

- API keys
- Payment secrets
- Database passwords
- Authentication secrets
- Private tokens

Use environment variables/secrets management.

## 23. Testing

Test at minimum:

- QR table identification
- Invalid/revoked QR
- Session expiration
- Location verification
- Location denial
- Outside-geofence ordering
- Menu availability
- Order creation
- Special instructions
- Kitchen status changes
- Waiter request
- Bill request
- UPI/payment states
- Cash confirmation
- Table creation
- QR replacement
- Excel export
- Marathi/English switching
- Mobile layout
- 3D fallback

## 24. Do Not Overbuild

Do not add unrelated features simply because they are technically possible.

The goal is a reliable restaurant platform, not a generic enterprise system.
