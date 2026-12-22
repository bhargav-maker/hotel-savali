# Hotel Savali — Architecture

## 1. Architecture Principle

Build one connected platform with separate interfaces:

- Customer Web App
- Kitchen Screen
- Manager Dashboard
- Public Restaurant Website

All interfaces communicate through a common backend/API and database.

The system must be modular so each interface can be developed and tested separately.

## 2. Recommended Technical Stack

### Frontend

- React
- TypeScript
- Modern CSS
- Responsive/mobile-first layout
- React Router where routing is needed

### 3D

- Three.js
- React Three Fiber where appropriate
- GLB/GLTF assets
- Blender for creating/optimizing realistic food and restaurant 3D assets

### Animation

- CSS transitions for lightweight UI motion
- GSAP or another suitable animation library where timeline/scroll animation is useful
- Avoid unnecessary JavaScript animation when CSS is sufficient

### Backend

Use a typed server/API architecture suitable for the selected hosting environment.

Responsibilities:

- Authentication
- QR validation
- Table/session management
- Location verification
- Menu data
- Orders
- Kitchen status
- Waiter requests
- Billing
- Payment status
- Manager analytics
- Excel exports

### Database

Use a relational database or another strongly structured database suitable for transactional restaurant data.

Core entities:

- Restaurant
- Tables
- QR Codes
- Sessions
- Menu Categories
- Menu Items
- Orders
- Order Items
- Special Instructions
- Waiter Requests
- Bills
- Payments
- Users/Staff
- Analytics/aggregations where appropriate

## 3. High-Level Flow

```text
Customer
   |
   | Scan QR
   v
Customer Web App
   |
   | QR/session validation
   | Location verification
   v
Backend API
   |
   v
Database
   |
   +---- Kitchen Screen
   |
   +---- Manager Dashboard
   |
   +---- Payment/Invoice state
   |
   +---- Excel Export
```

## 4. Customer Ordering Flow

```text
Scan QR
  |
Identify QR + Table
  |
Create short-lived session
  |
Request browser location permission
  |
Send verification request
  |
Server checks QR/session/location
  |
  +-- Invalid --> Block ordering
  |
  +-- Valid --> Open table ordering
                    |
                  Menu
                    |
                  Cart
                    |
              Special instructions
                    |
                Place order
                    |
               Kitchen screen
                    |
              Status updates
                    |
              Bill requested
                    |
          UPI / QR / Cash
```

## 5. QR Architecture

Every QR must represent a server-controlled table identity.

Do not rely on a plain editable table number in the URL.

Use a secure identifier/token associated with:

- Restaurant
- Table
- QR version/status
- Creation/replacement information

When a QR is replaced:

1. Create a new active QR identity.
2. Revoke/disable the previous QR identity.
3. Print the new QR.
4. Preserve historical order data.

## 6. Session Architecture

Ordering sessions should be short-lived.

A session should contain enough server-side information to establish:

- Restaurant
- Table
- QR identity
- Session creation time
- Expiration time
- Relevant verification state
- Order context

Do not trust client-side values for security-sensitive decisions.

## 7. Location Verification

The restaurant has a fixed configured latitude/longitude and configurable radius.

The browser requests location permission.

The server validates the received location against the restaurant boundary.

Use location as one layer of verification, not the only security mechanism.

Because mobile GPS is not exact indoors, design tolerance and failure handling carefully.

No restaurant Wi-Fi is required.

## 8. Manager Architecture

Manager actions:

```text
Manager Login
   |
Dashboard
   |
   +-- Orders
   +-- Menu
   +-- Categories
   +-- Tables
   +-- QR Codes
   +-- Payments
   +-- Analytics
   +-- Excel Export
   +-- Restaurant Content
```

## 9. Kitchen Architecture

Kitchen should receive order updates in near real time where practical.

Kitchen sees:

- New orders
- Table
- Items
- Quantities
- Notes
- Status

Kitchen actions update the shared order state so the customer and manager can see appropriate status.

## 10. Menu Architecture

Categories and items must be database-driven.

Example:

```text
Menu
├── Veg
├── Non-Veg
├── Starters
├── Roti & Naan
├── Rice
├── Dal
├── Chinese
├── Beverages
└── Desserts
```

Each item supports Marathi and English content.

Do not hard-code the final menu into UI components.

The actual Hotel Savali menu card should be entered into structured menu data.

## 11. Payment Architecture

Payment state must be separate from order state.

An order can be:

- Preparing

while its payment can independently be:

- Pending

Never infer successful payment merely from a frontend button click.

## 12. Excel Architecture

Generate structured exports from backend data.

Avoid making Excel files the primary database.

Excel is an export/reporting format.

## 13. Suggested Project Structure

```text
hotel-savali/
├── apps/
│   ├── customer/
│   ├── kitchen/
│   └── manager/
├── public-site/
├── backend/
├── database/
├── shared/
│   ├── types/
│   ├── validation/
│   ├── constants/
│   └── utils/
├── assets/
│   ├── food-3d/
│   ├── images/
│   └── icons/
├── scripts/
├── exports/
└── docs/
    ├── PRD.md
    ├── Architecture.md
    ├── Rules.md
    └── Phases.md
```

Exact framework structure may be adjusted by the implementation environment, but separation of responsibilities must remain.

## 14. Shared Data Principle

All interfaces must use the same source of truth.

Example:

Manager changes:

`Paneer Tikka = unavailable`

Then the customer menu must reflect that state.

Kitchen updates:

`Order #1048 = Ready`

Then the relevant customer/manager order status must update.

Manager adds:

`Table 12`

The QR/table management system must be able to generate its QR without code changes.

## 15. 3D Asset Pipeline

```text
Blender
  |
Create realistic food/plate/ingredient asset
  |
Optimize geometry and textures
  |
Export GLB/GLTF
  |
Web asset loader
  |
Three.js / React Three Fiber
  |
Interactive animation
```

Use different asset quality levels where necessary for mobile performance.

## 16. Security Principle

Never trust:

- Table number from the client
- Price from the client
- Payment success from the client
- Manager permissions from the client
- Order status from the client
- Location verification performed only in frontend code

Security-sensitive decisions must be validated server-side.
