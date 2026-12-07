# AI Interaction Record

This document provides representative examples of how our team used AI during the development of Canary. AI was mainly used to help understand technical concepts, investigate bugs, explore implementation approaches and generate sample testing data. We reviewed AI suggestions against our project requirements, adapted them where necessary and tested the resulting implementations.

---

## 1. Planning Role-Based Access Control

### Prompt

"What is a clean way to implement role-based access control in a Next.js application using Better Auth and Prisma? Our application has two roles: admins and viewers. Admins should be able to manage datasets, checks, alerts and users, while viewers should be able to view datasets, runs and alerts and upload new CSV files. How should we organize the permission checks to make sure users cannot access restricted functionality?"

### AI Response (summary)

The AI suggested implementing role-based access control through a combination of user roles, server-side session validation and permission checks.

It recommended:

1. Storing a role field for each user and assigning new accounts a default non-admin role.
2. Checking the user's session and role before allowing access to restricted pages and functionality.
3. Hiding admin-only interface elements from viewers while enforcing the same restrictions on the server.
4. Using shared authorization helper functions to avoid repeating permission logic throughout the application.

It also discussed using middleware for authorization and suggested simplifying permissions for non-admin users.

### What Our Team Did With It

- The suggestions helped us plan a consistent authorization structure and understand why permissions needed to be enforced on the server rather than relying only on hiding buttons.
- We evaluated the suggestions against our actual requirements. Applying identical permissions to all authenticated users would not work because viewers needed to retain the ability to upload CSV files while being restricted from administrative actions.
- We implemented authorization using Better Auth, the Prisma user role field and server-side helpers such as `requireUser()`, `requireRole()` and `getCurrentUser()` in `src/lib/authz.ts`. We verified the implementation by testing both roles, checking restricted pages and attempting unauthorized admin actions as a viewer.

---

## 2. Debugging the Required Columns List on the Checks Page

### Prompt

"In our Next.js application, users can upload CSV files and create data quality checks based on the columns in those files. We are experiencing an issue where the required columns list appears correctly when the checks page is first opened, but after uploading a new dataset version and returning to the checks page, the list is empty. What could cause this behaviour, and how can we make sure the form displays the latest columns?"

### AI Response (summary)

The AI helped investigate possible causes related to client-side state management and Next.js navigation behaviour.

It suggested that the checks form might be preserving its previous state when users navigate away and return to the page. As a result, the form was not necessarily refreshing its column information after a new dataset version was uploaded.

The AI suggested reviewing how the form initializes and updates its state, particularly when new dataset information becomes available.

### What Our Team Did With It

- We used the explanation to investigate how the checks form maintained its state during navigation and why the latest dataset columns were not appearing.
- We addressed the issue by resetting the form when a new version was profiled and adding a button that allows users to reload columns from the latest upload.
- We verified the changes by uploading a new dataset version, navigating back to the checks page and confirming that the latest columns appeared correctly.

---

## 3. Generating Sample CSV Files for Data Quality Testing

### Prompt

"We are building a data quality monitoring application that allows users to upload recurring CSV datasets and run different validation checks. Can you help us create sample CSV files containing specific data quality issues, such as missing values, duplicate IDs, invalid column values and inconsistent data? We want to use these files to test whether our application can correctly identify the problems."

### AI Response (summary)

The AI assisted with generating sample CSV data containing different types of data quality problems. It provided example rows with missing values, repeated identifiers, invalid values and inconsistent data that could be used to test the application's CSV parser, profiler and validation checks.

It also helped organize the sample data so that different issues could be tested using separate datasets.

### What Our Team Did With It

- The generated CSV files provided a starting point for creating sample datasets and testing the application's data quality checks.
- We reviewed and modified the generated files to ensure they contained the specific issues we wanted to test and matched the expected CSV structure.
- We used the resulting files to test the parser, profiling functionality and check engine, comparing the application's results against the known issues in the datasets.

---

## 4. Investigating the Sign-Out Navigation Issue

### Prompt

"In our Next.js application, the sign-out button sometimes remains stuck displaying 'Signing out…' after a user attempts to sign out. Can you help us investigate possible causes related to authentication, client-side navigation and session handling? What should we check to make sure the sign-out process completes correctly?"

### AI Response (summary)

The AI helped investigate possible issues involving the sign-out process, authentication state and client-side navigation.

It suggested reviewing how the application handled the sign-out request, updated the user's authentication state and navigated back to the sign-in page. It also highlighted that a loading state could remain active if the expected navigation or state update did not complete.

### What Our Team Did With It

- We used the suggestions to investigate the sign-out workflow and understand why the interface remained in its loading state.
- We reviewed the navigation and authentication behaviour and adjusted the implementation to resolve the issue.
- We verified the fix by repeating sign-in and sign-out cycles and confirming that users were returned to the expected sign-in experience.

---

## Overall Reflection

AI was useful throughout development as a supporting tool for understanding unfamiliar technologies, investigating unexpected application behaviour and speeding up certain development tasks. However, its suggestions were not treated as final solutions. We compared recommendations against our application requirements and existing code, made changes where necessary and verified the results through automated tests and manual testing.

These interactions helped us work through technical challenges while keeping the final implementation decisions, integration and verification under our team's responsibility.
