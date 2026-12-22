# Hotel Savali — Project Requirements Document

## 1. Project Overview

Build a connected digital restaurant platform for **Hotel Savali Pure Veg Family Restaurant**.

The platform has three separate interfaces connected to one backend:

1. Customer Web App
2. Kitchen Screen
3. Manager Dashboard

The platform also includes the restaurant's public-facing website, table-specific QR ordering, location/session verification, billing and payment options, Excel-compatible data/export, menu management, table/QR management, waiter requests, analytics, and a premium mobile-first 3D food experience.

The system must remain simple for restaurant staff while the underlying system handles the technical work automatically.

## 2. Main Goals

- Allow customers to scan a QR code at their table and order digitally.
- Identify the exact table from the QR code.
- Verify that the customer is physically near the restaurant before allowing dine-in ordering.
- Use short-lived ordering sessions.
- Work without restaurant Wi-Fi.
- Give the kitchen a focused order-management screen.
- Give the manager a complete control and analytics dashboard.
- Allow the manager to add tables and generate/replace printable QR codes without developer involvement.
- Provide a beautiful public restaurant website.
- Support Marathi by default and English as an alternative.
- Provide UPI, QR payment and cash-payment options.
- Keep all data connected through one backend/database while keeping the interfaces separate.
- Make the customer experience mobile-first.
- Use realistic 3D food and subtle animations without making ordering slow or confusing.
- Support structured Excel export.

## 3. Target Users

### Customers
Customers sitting inside Hotel Savali who scan a table QR and want to browse the menu, order, request a waiter, request a bill, and pay.

### Kitchen Staff
Staff who need to see incoming orders, table numbers, quantities, special instructions, and order status.

### Manager
The restaurant manager/owner who needs to manage tables, QR codes, menu items, availability, orders, revenue, analytics, payments, and exports.

## 4. Customer Web App

### QR Entry

Each table has a unique QR identity:

- QR-01 / Table 01
- QR-02 / Table 02
- QR-03 / Table 03
- etc.

Scanning the QR must identify the table.

Customers must not be able to simply edit a table number in a URL and access another table's session.

### Location Verification

After scanning:

1. Identify the QR/table.
2. Create or prepare a short-lived session.
3. Ask the browser for location permission.
4. Obtain the customer's approximate device location.
5. Send the relevant verification data to the backend.
6. Verify whether the customer is within the configured restaurant geofence.
7. If valid, allow dine-in ordering.
8. If invalid, block ordering and explain that the customer must be at the restaurant.

No restaurant Wi-Fi is required.

The location radius must be configurable. Do not assume phone GPS can provide mathematically exact 5-meter accuracy.

### Language

Default customer language: **Marathi**.

Alternative: **English**.

Language switching must cover customer-facing UI, menu labels, descriptions, buttons, order status, instructions, validation messages, waiter requests, billing and payment screens.

Food items should support separate Marathi and English names/descriptions rather than relying only on automatic translation.

## 5. Restaurant Website

The public website must present Hotel Savali professionally.

Sections may include:

- Home
- About
- Restaurant information
- Food/menu
- Special dishes
- Gallery
- Reviews
- Location
- Opening hours
- Contact
- Directions
- Visit/order CTA

The public website can be visited from anywhere.

A person outside the restaurant can browse the website but cannot place a valid dine-in order without QR/session/location verification.

## 6. Menu

Menu categories must be configurable.

Initial structure:

- Veg
- Non-Veg (only if applicable to the actual restaurant)
- Starters
- Roti & Naan
- Rice
- Dal
- Chinese
- Beverages
- Desserts
- Other restaurant-specific categories

Do NOT create a separate generic "Main Course" category if the restaurant's menu structure already uses Veg/Non-Veg/Roti/Naan/etc. as the main food sections.

Each menu item should support:

- Marathi name
- English name
- Marathi description
- English description
- Price
- Category
- Food image
- Availability
- Veg/non-veg classification where relevant
- Optional item notes

The final real menu card supplied for Hotel Savali must be incorporated into the project's menu/data specification rather than using generic placeholder food items.

## 7. Ordering

Customers can:

- Browse categories
- View item details
- Select quantity
- Add items to cart
- Add special instructions
- Place an order
- Add more items during the active session
- View current order
- View order status
- Call waiter
- Request bill

Examples of special instructions:

- Less spicy
- Little salt
- Extra onions
- Other customer notes

Customer notes must be displayed clearly to kitchen staff.

## 8. Kitchen Screen

The kitchen interface must be focused and simple.

Each order should show:

- Order number
- Table number
- Items
- Quantity
- Customer special instructions
- Time/order age
- Current status

Order states:

- New
- Accepted
- Preparing
- Ready
- Served
- Rejected
- Cancelled where applicable

Kitchen staff can accept/reject orders and update status.

Kitchen staff should not need access to revenue analytics or unnecessary management features.

## 9. Manager Dashboard

The manager dashboard is the main control centre.

### Overview

Show:

- Today's revenue
- Order count
- Average order value
- Current orders
- Completed orders
- Cancelled orders
- Popular items
- Popular categories
- Peak ordering periods
- Table activity
- Payment status

### Menu Management

Manager can:

- Add item
- Edit item
- Delete item
- Change price
- Change descriptions
- Upload/change image
- Mark item available/unavailable
- Create/edit/delete categories
- Reorder categories
- Maintain Marathi and English content

### Table Management

Manager can:

- Add tables
- Rename/reassign table numbers when appropriate
- Generate QR
- Replace QR
- Revoke an old QR
- Disable/enable a table
- Print QR codes
- Generate QR sheets/cards for newly added tables

No developer should be required for normal table/QR operations.

## 10. Waiter Requests

Customer actions:

- Call Waiter
- Request Bill

Manager/staff should see:

- Table number
- Request type
- Time
- Status

Staff can mark the request handled.

## 11. Billing and Payments

After requesting/receiving the bill, show:

- Table number
- Order number
- Itemized bill
- Total amount
- Payment options

Payment options:

### UPI
Provide a supported UPI payment flow. The system must not falsely claim that a normal website can inspect installed UPI apps directly. Where supported, the device/payment mechanism can present available UPI choices.

### QR Payment
Show the restaurant's configured payment QR.

### Cash
Customer can select "Pay by Cash". The restaurant receives a cash-payment request and the payment remains pending until staff confirms it.

Payment status must include appropriate states such as:

- Pending
- Paid
- Failed
- Cash Pending
- Cash Confirmed

Never mark a payment as successful merely because a customer clicked a payment button.

## 12. Excel

Data must be structured for Excel export.

Possible exports/sheets:

- Orders
- Order Items
- Revenue
- Payments
- Menu
- Tables
- Daily Summary
- Analytics

Use structured columns rather than storing important business data only as free-form text.

## 13. 3D and Animation Experience

The customer-facing website should have a premium food-focused visual experience.

Potential features:

- Realistic floating plate in hero section
- Realistic food assets
- Floating food ingredients such as coriander, chilli and spices
- 3D menu cards
- 3D food carousel
- Plate spin when selecting a section/dish
- Ingredient reveal animation
- Dish reveal transitions
- Add-to-cart food animation
- Smooth category transitions
- Scroll-based depth/parallax
- Animated order confirmation
- Animated order-status progression
- Subtle waiter/bell animation
- 3D/animated table QR entry transition

The animation system must remain mobile-first and must not interfere with ordering.

3D assets may be created/optimized in Blender and delivered to the web app using suitable web 3D formats such as GLB/GLTF.

## 14. Mobile-First Requirement

The customer interface must be designed primarily for phones.

Use:

- Touch-friendly controls
- Swipe-friendly carousels
- Large tap targets
- Optimized 3D assets
- Lazy loading
- Compressed textures/assets
- Short, responsive animations
- Reduced-motion support
- Graceful fallback if 3D fails to load

The core ordering flow must remain fast even on lower-end phones.

## 15. Non-Goals

Do not unnecessarily add:

- Hotel room booking
- Hotel-room management
- Loyalty systems
- Delivery marketplace
- Complex CRM
- Restaurant Wi-Fi dependency
- Unnecessary customer data collection
- Features that are not required for Hotel Savali's current use case

The project should remain focused on the restaurant website, QR dine-in ordering, kitchen operations, manager control, payments, analytics and Excel data.
