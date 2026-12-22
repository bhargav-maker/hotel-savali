# Hotel Savali — Development Phases

## Phase 0 — Requirements and Data Preparation

Goal: establish the exact restaurant information before building the final UI.

Tasks:

- Confirm Hotel Savali restaurant information.
- Collect the actual menu card.
- Convert the real menu into structured categories/items.
- Prepare Marathi and English names/descriptions.
- Confirm restaurant location coordinates.
- Confirm initial table count.
- Confirm payment details/UPI configuration.
- Collect approved restaurant photos/logo/assets where available.

Do not build fake final menu data when the actual menu card is available.

## Phase 1 — Project Foundation

Build:

- Project structure
- TypeScript setup
- Shared types
- Environment configuration
- Database connection
- Backend foundation
- Basic authentication structure
- Error-handling foundation

Deliverable:

A clean project that runs locally and has the basic shared architecture.

## Phase 2 — Database and Core Models

Create models/tables for:

- Restaurant
- Tables
- QR codes
- Sessions
- Menu categories
- Menu items
- Orders
- Order items
- Waiter requests
- Bills
- Payments
- Staff/users

Add validation and relationships.

Deliverable:

Core data layer working.

## Phase 3 — Manager Authentication and Dashboard Foundation

Build:

- Manager login
- Manager dashboard shell
- Navigation
- Basic overview
- Restaurant settings

Deliverable:

Manager can securely enter the management system.

## Phase 4 — Menu Management

Build:

- Categories
- Menu items
- Marathi/English content
- Prices
- Images
- Availability
- Category ordering

Deliverable:

Manager can completely maintain the menu without developer help.

## Phase 5 — Table and QR Management

Build:

- Table list
- Add table
- Disable table
- Generate QR
- Replace QR
- Revoke old QR
- Print QR
- QR/table association

Deliverable:

Manager can add/replace tables and QR codes independently.

## Phase 6 — Customer Website

Build the public restaurant website:

- Home
- About
- Menu presentation
- Gallery
- Restaurant information
- Location
- Contact
- Opening hours
- Directions

Make it mobile-first.

Deliverable:

A complete public Hotel Savali website.

## Phase 7 — Customer QR Ordering

Build:

- QR scan entry
- Table identification
- Short-lived session
- Browser location permission
- Server-side location verification
- Geofence configuration
- Customer menu
- Cart
- Quantity
- Special instructions
- Place order
- Add more items
- Order status

Deliverable:

A customer sitting at a valid table can order through the QR.

## Phase 8 — Kitchen Screen

Build:

- New orders
- Table number
- Items
- Quantities
- Customer notes
- Accept/reject
- Preparing
- Ready
- Served

Add near-real-time order updates where appropriate.

Deliverable:

Kitchen can operate orders without using the manager dashboard.

## Phase 9 — Waiter Requests

Build:

- Call Waiter
- Request Bill
- Staff request queue
- Request status

Deliverable:

Customer can request staff help digitally.

## Phase 10 — Billing and Payments

Build:

- Bill generation
- Itemized bill
- Total calculation
- UPI payment flow
- Restaurant QR payment
- Cash payment request
- Payment states
- Staff cash confirmation

Deliverable:

Customer can finish their visit using UPI/QR/cash.

## Phase 11 — Manager Analytics

Build:

- Revenue
- Order count
- Average order value
- Popular dishes
- Popular categories
- Peak periods
- Table statistics
- Payment statistics

Deliverable:

Manager gets useful business information from actual orders.

## Phase 12 — Excel Export

Build exports for:

- Orders
- Order items
- Revenue
- Payments
- Menu
- Tables
- Daily summary
- Analytics

Deliverable:

Manager can export structured data for Excel.

## Phase 13 — 3D Food Experience

Only after the functional system is stable.

Build:

- Blender food/plate assets
- GLB/GLTF pipeline
- Floating realistic plate
- Floating ingredients
- 3D menu cards
- 3D food carousel
- Plate spin
- Ingredient reveal
- Dish reveal
- Add-to-cart animation
- Scroll/depth effects
- Order confirmation animation

Deliverable:

Premium visual experience without damaging usability.

## Phase 14 — Mobile Optimization

Test on:

- Small phones
- Mid-range phones
- Lower-end Android devices
- Modern iPhones where applicable

Optimize:

- 3D assets
- Images
- JavaScript
- Loading
- Touch interactions
- Animation
- Reduced motion

Deliverable:

Fast and usable mobile customer experience.

## Phase 15 — Security and Edge-Case Testing

Test:

- Fake/modified table IDs
- Revoked QR
- Expired session
- Location denied
- Outside restaurant
- GPS inaccuracy
- Repeated requests
- Duplicate orders
- Price manipulation attempts
- Payment confirmation
- Unauthorized manager actions

Deliverable:

Security and reliability review.

## Phase 16 — Final Restaurant Data and Launch Preparation

- Insert verified Hotel Savali menu.
- Insert approved restaurant information.
- Insert approved images.
- Set location.
- Set initial tables.
- Generate final QR codes.
- Configure payment information.
- Verify Marathi and English.
- Test kitchen workflow.
- Test manager workflow.
- Test customer workflow.
- Test printing.

Deliverable:

Production-ready Hotel Savali system.

# Future Memory.md

Do NOT create Memory.md as part of the initial project.

Create it once development begins and maintain it as a compact project-state file containing:

- Current phase
- Completed features
- Current implementation
- Important technical decisions
- Database changes
- Known bugs
- Pending work
- Next recommended task
- Deployment/configuration notes
- Any decisions that a new AI coding session must know

Memory.md must be updated after meaningful implementation milestones so a new AI session can continue without rereading the entire codebase.
