// THE WHEEL DEAL - API smoke test (auth, roles, dashboards, refresh, logout)
//
// Run from the BACKEND folder while the server is running:
//     node scripts/smoke-test.js
//
// Reads from BACKEND/.env:
//     TEST_EMAIL, TEST_PASSWORD                         required - your existing test account
//     TEST_SINGLE_ROLE_EMAIL, TEST_SINGLE_ROLE_PASSWORD optional - an existing owner-only or renter-only account
//     API_BASE_URL                                      optional - default http://localhost:5000/api/v1
//
// Safety:
//     - creates no accounts, vehicles or roles; changes no data
//     - only ends the sessions this script itself opens
//     - never prints passwords or tokens

const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env"), quiet: true });

const BASE_URL = process.env.API_BASE_URL || "http://localhost:5000/api/v1";

// ---------------- result tracking ----------------

const results = [];                                              // every test outcome in order

function record(status, name, detail) {
    results.push({ status: status, name: name });                // remember for the summary
    let line = "  [" + status + "] " + name;                     // e.g. [PASS] login works
    if (detail) {
        line = line + "  -> " + detail;                          // extra info only when useful
    }
    console.log(line);
}

function pass(name, detail) {
    record("PASS", name, detail);
}

function fail(name, detail) {
    record("FAIL", name, detail);
}

function skip(name, reason) {
    record("SKIPPED", name, reason);
}

function section(title) {
    console.log("");                                             // blank line between sections
    console.log(title);
}

// hide most of an email: test@gmail.com -> t***@gmail.com
function maskEmail(email) {
    const atPosition = email.indexOf("@");
    if (atPosition < 1) {
        return "***";
    }
    return email.charAt(0) + "***" + email.slice(atPosition);
}

// ---------------- HTTP helper ----------------

// Call the API. Returns { status, code, data }. Never prints anything itself.
async function callApi(method, route, options) {
    if (!options) {
        options = {};
    }

    const headers = {};                                          // request headers
    if (options.token) {
        headers["Authorization"] = "Bearer " + options.token;    // normal signed-in call
    }
    if (options.rawAuthorization !== undefined) {
        headers["Authorization"] = options.rawAuthorization;     // deliberately broken header
    }

    let body = undefined;
    if (options.body !== undefined) {
        headers["Content-Type"] = "application/json";            // we send JSON
        body = JSON.stringify(options.body);
    }

    try {
        const response = await fetch(BASE_URL + route, { method: method, headers: headers, body: body });

        let json = null;
        try {
            json = await response.json();                        // all API responses are JSON
        } catch (error) {
            json = null;                                         // e.g. empty body
        }

        let code = "-";
        let data = null;
        if (json) {
            if (json.code) {
                code = json.code;                                // error code like ROLE_REQUIRED
            }
            data = json.data;                                    // payload on success
        }

        return { status: response.status, code: code, data: data };
    } catch (error) {
        return { status: 0, code: "NETWORK_ERROR", data: null }; // server not reachable
    }
}

// PASS if status (and code, when given) match, otherwise FAIL with what we got
function expectResponse(name, response, expectedStatus, expectedCode) {
    let ok = response.status === expectedStatus;
    if (expectedCode && response.code !== expectedCode) {
        ok = false;
    }

    let expectedText = String(expectedStatus);
    if (expectedCode) {
        expectedText = expectedText + " " + expectedCode;
    }
    const gotText = response.status + " " + response.code;

    if (ok) {
        pass(name, gotText);
    } else {
        fail(name, "expected " + expectedText + ", got " + gotText);
    }
    return ok;
}

// ---------------- role helpers (same rules as dashboard.service.ts) ----------------

function dashboardsForRoles(roles) {
    const dashboards = [];
    if (roles.includes("OWNER")) {
        dashboards.push("owner");
    }
    if (roles.includes("RENTER")) {
        dashboards.push("renter");
    }
    if (roles.includes("ADMIN")) {
        dashboards.push("admin");
    }
    return dashboards;
}

function defaultDashboardForRoles(roles) {
    const dashboards = dashboardsForRoles(roles);
    if (dashboards.length === 0) {
        return "none";
    }
    if (dashboards.length === 1) {
        return dashboards[0];
    }
    return "select";
}

// same list, same order?
function sameList(first, second) {
    if (!Array.isArray(first) || !Array.isArray(second)) {
        return false;
    }
    if (first.length !== second.length) {
        return false;
    }
    for (let index = 0; index < first.length; index++) {
        if (first[index] !== second[index]) {
            return false;
        }
    }
    return true;
}

// Change one character in the token's signature so it is no longer valid.
// We change the FIRST signature character: the last one can hold only padding bits,
// so changing it might not change the signature at all.
function tamperToken(token) {
    const parts = token.split(".");
    if (parts.length !== 3 || parts[2].length === 0) {
        return token + "x";
    }
    const signature = parts[2];
    let replacement = "A";
    if (signature.charAt(0) === "A") {
        replacement = "B";
    }
    parts[2] = replacement + signature.slice(1);
    return parts.join(".");
}

// ---------------- sessions opened by this script ----------------

// tokens of sessions this script opened and has not logged out yet
const openSessions = [];

function rememberSession(accessToken) {
    openSessions.push(accessToken);
}

function forgetSession(accessToken) {
    const position = openSessions.indexOf(accessToken);
    if (position !== -1) {
        openSessions.splice(position, 1);
    }
}

// ---------------- the tests ----------------

async function runTests() {
    console.log("THE WHEEL DEAL - API smoke test");
    console.log("API: " + BASE_URL);

    // ===== 1. Preflight =====
    section("1. Preflight");

    const testEmail = process.env.TEST_EMAIL || "";
    const testPassword = process.env.TEST_PASSWORD || "";
    const singleEmail = process.env.TEST_SINGLE_ROLE_EMAIL || "";
    const singlePassword = process.env.TEST_SINGLE_ROLE_PASSWORD || "";

    const haveMainAccount = testEmail !== "" && testPassword !== "";
    if (haveMainAccount) {
        pass("TEST_EMAIL and TEST_PASSWORD are set", maskEmail(testEmail));
    } else {
        fail("TEST_EMAIL and TEST_PASSWORD are set", "add them to BACKEND/.env");
    }

    const health = await callApi("GET", "/health");
    let serverUp = false;
    if (health.status === 200 && health.data && health.data.database === "connected") {
        serverUp = true;
        pass("GET /health - API up and database connected");
    } else if (health.status === 0) {
        fail("GET /health - API up and database connected", "server not reachable - is `npm run dev` running?");
    } else {
        fail("GET /health - API up and database connected", "got " + health.status);
    }

    if (!serverUp) {
        skip("all remaining tests", "server is not healthy");
        return;
    }

    // ===== 2. Missing and invalid tokens (no login needed) =====
    section("2. Missing and invalid tokens");

    let response = await callApi("GET", "/auth/me");
    expectResponse("GET /auth/me with no Authorization header -> 401", response, 401, "AUTH_REQUIRED");

    response = await callApi("GET", "/auth/me", { rawAuthorization: "Token abc123" });
    expectResponse("GET /auth/me with non-Bearer header -> 401", response, 401, "AUTH_REQUIRED");

    response = await callApi("GET", "/auth/me", { rawAuthorization: "Bearer " });
    expectResponse("GET /auth/me with empty Bearer token -> 401", response, 401, "AUTH_REQUIRED");

    response = await callApi("GET", "/auth/me", { token: "not-a-real-token" });
    expectResponse("GET /auth/me with garbage token -> 401", response, 401, "INVALID_TOKEN");

    response = await callApi("GET", "/dashboard", { token: "not-a-real-token" });
    expectResponse("GET /dashboard with garbage token -> 401", response, 401, "INVALID_TOKEN");

    response = await callApi("GET", "/dashboard/owner");
    expectResponse("GET /dashboard/owner with no token -> 401", response, 401, "AUTH_REQUIRED");

    response = await callApi("POST", "/dashboard/switch", { body: { dashboard: "owner" } });
    expectResponse("POST /dashboard/switch with no token -> 401", response, 401, "AUTH_REQUIRED");

    response = await callApi("POST", "/auth/logout");
    expectResponse("POST /auth/logout with no token -> 401", response, 401, "AUTH_REQUIRED");

    response = await callApi("GET", "/vehicles/mine");
    expectResponse("GET /vehicles/mine with no token -> 401", response, 401, "AUTH_REQUIRED");

    if (!haveMainAccount) {
        skip("all signed-in tests", "TEST_EMAIL / TEST_PASSWORD missing");
        return;
    }

    // ===== 3. Login with the main test account =====
    section("3. Login (main test account)");

    response = await callApi("POST", "/auth/login", {
        body: { email: testEmail, password: testPassword + "-wrong" },
    });
    expectResponse("POST /auth/login with wrong password -> 401", response, 401, "INVALID_CREDENTIALS");

    response = await callApi("POST", "/auth/login", {
        body: { email: testEmail, password: testPassword },
    });

    let accessToken = "";
    let refreshToken = "";
    let roles = [];
    let loggedIn = false;

    if (response.status === 200 && response.data && response.data.session && response.data.user) {
        accessToken = response.data.session.accessToken || "";
        refreshToken = response.data.session.refreshToken || "";
        roles = response.data.user.roles || [];
        loggedIn = accessToken !== "" && refreshToken !== "";
    }

    if (loggedIn) {
        rememberSession(accessToken);
        pass("POST /auth/login with correct password -> 200 + tokens", "roles: " + roles.join(", "));
    } else {
        fail("POST /auth/login with correct password -> 200 + tokens", "got " + response.status + " " + response.code);
        skip("all signed-in tests", "login failed");
        return;
    }

    const expectedDefault = defaultDashboardForRoles(roles);
    if (response.data.redirectTo === expectedDefault) {
        pass("login redirectTo matches roles", "redirectTo: " + response.data.redirectTo);
    } else {
        fail("login redirectTo matches roles", "expected " + expectedDefault + ", got " + response.data.redirectTo);
    }

    const isOwner = roles.includes("OWNER");
    const isRenter = roles.includes("RENTER");
    const isAdmin = roles.includes("ADMIN");

    // ===== 4. Real token vs tampered token =====
    section("4. Token checks");

    response = await callApi("GET", "/auth/me", { token: accessToken });
    if (expectResponse("GET /auth/me with valid token -> 200", response, 200)) {
        const meRoles = (response.data && response.data.roles) || [];
        if (sameList(meRoles.slice().sort(), roles.slice().sort())) {
            pass("GET /auth/me roles match login roles");
        } else {
            fail("GET /auth/me roles match login roles", "login: " + roles.join(",") + " / me: " + meRoles.join(","));
        }
    }

    response = await callApi("GET", "/auth/me", { token: tamperToken(accessToken) });
    expectResponse("GET /auth/me with tampered token -> 401", response, 401, "INVALID_TOKEN");

    // ===== 5. Dashboards and role restrictions (main account) =====
    section("5. Dashboards and role restrictions (main account)");

    response = await callApi("GET", "/dashboard", { token: accessToken });
    if (expectResponse("GET /dashboard -> 200", response, 200)) {
        const expectedList = dashboardsForRoles(roles);
        if (sameList(response.data.dashboards, expectedList)) {
            pass("GET /dashboard lists the right dashboards", expectedList.join(", "));
        } else {
            fail("GET /dashboard lists the right dashboards", "expected " + expectedList.join(","));
        }
        if (response.data.defaultDashboard === expectedDefault) {
            pass("GET /dashboard defaultDashboard is correct", expectedDefault);
        } else {
            fail("GET /dashboard defaultDashboard is correct", "expected " + expectedDefault);
        }
    }

    // owner dashboard: 200 for owners, 403 for everyone else
    response = await callApi("GET", "/dashboard/owner", { token: accessToken });
    if (isOwner) {
        expectResponse("GET /dashboard/owner as owner -> 200", response, 200);
    } else {
        expectResponse("GET /dashboard/owner without OWNER role -> 403", response, 403, "ROLE_REQUIRED");
    }

    // renter dashboard: 200 for renters, 403 for everyone else
    response = await callApi("GET", "/dashboard/renter", { token: accessToken });
    if (isRenter) {
        expectResponse("GET /dashboard/renter as renter -> 200", response, 200);
    } else {
        expectResponse("GET /dashboard/renter without RENTER role -> 403", response, 403, "ROLE_REQUIRED");
    }

    // switching to each dashboard
    const switchTargets = ["owner", "renter", "admin"];
    for (const target of switchTargets) {
        response = await callApi("POST", "/dashboard/switch", { token: accessToken, body: { dashboard: target } });
        const allowed = dashboardsForRoles(roles).includes(target);
        if (allowed) {
            if (expectResponse("POST /dashboard/switch to " + target + " -> 200", response, 200)) {
                if (!response.data || response.data.dashboard !== target) {
                    fail("switch response names the " + target + " dashboard");
                }
            }
        } else {
            expectResponse("POST /dashboard/switch to " + target + " without the role -> 403", response, 403, "ROLE_REQUIRED");
        }
    }

    response = await callApi("POST", "/dashboard/switch", { token: accessToken, body: { dashboard: "superuser" } });
    expectResponse("POST /dashboard/switch to unknown dashboard -> 400", response, 400, "VALIDATION_FAILED");

    response = await callApi("POST", "/dashboard/switch", { token: accessToken, body: {} });
    expectResponse("POST /dashboard/switch with empty body -> 400", response, 400, "VALIDATION_FAILED");

    response = await callApi("POST", "/dashboard/switch", {
        token: accessToken,
        body: { dashboard: "owner", role: "ADMIN" },
    });
    expectResponse("POST /dashboard/switch with extra field -> 400", response, 400, "VALIDATION_FAILED");

    // owner-only vehicle routes, tested WITHOUT creating anything:
    // an empty body passes the role check (owner) and then fails validation -> 400, nothing saved
    response = await callApi("POST", "/vehicles", { token: accessToken, body: {} });
    if (isOwner) {
        expectResponse("POST /vehicles as owner, empty body -> 400 (role ok, nothing saved)", response, 400, "VALIDATION_FAILED");
    } else {
        expectResponse("POST /vehicles without OWNER role -> 403", response, 403, "ROLE_REQUIRED");
    }

    response = await callApi("POST", "/vehicles", { token: accessToken, body: { ownerId: "someone-else" } });
    if (isOwner) {
        expectResponse("POST /vehicles with ownerId in body -> 400 (rejected)", response, 400, "VALIDATION_FAILED");
    } else {
        skip("POST /vehicles with ownerId in body -> 400", "account is not an owner");
    }

    response = await callApi("GET", "/vehicles/mine", { token: accessToken });
    if (isOwner) {
        expectResponse("GET /vehicles/mine as owner -> 200", response, 200);
    } else {
        expectResponse("GET /vehicles/mine without OWNER role -> 403", response, 403, "ROLE_REQUIRED");
    }

    // adding roles, tested WITHOUT changing anything
    response = await callApi("POST", "/auth/roles", { token: accessToken, body: { role: "admin" } });
    expectResponse("POST /auth/roles asking for admin -> 400 (not self-service)", response, 400, "VALIDATION_FAILED");

    if (isOwner) {
        response = await callApi("POST", "/auth/roles", { token: accessToken, body: { role: "owner" } });
        expectResponse("POST /auth/roles for a role already held -> 409", response, 409, "ROLE_ALREADY_ASSIGNED");
    } else if (isRenter) {
        response = await callApi("POST", "/auth/roles", { token: accessToken, body: { role: "renter" } });
        expectResponse("POST /auth/roles for a role already held -> 409", response, 409, "ROLE_ALREADY_ASSIGNED");
    } else {
        skip("POST /auth/roles for a role already held -> 409", "account has no owner/renter role");
    }

    if (isAdmin) {
        skip("ADMIN-specific checks", "none in this backend yet");
    }

    // ===== 6. Single-role account (optional) =====
    section("6. Single-role account (optional)");

    if (singleEmail === "" || singlePassword === "") {
        skip("single-role login, redirect and blocked routes", "TEST_SINGLE_ROLE_EMAIL / PASSWORD not set");
    } else {
        response = await callApi("POST", "/auth/login", { body: { email: singleEmail, password: singlePassword } });

        let singleToken = "";
        let singleRoles = [];
        if (response.status === 200 && response.data && response.data.session) {
            singleToken = response.data.session.accessToken || "";
            singleRoles = response.data.user.roles || [];
        }

        if (singleToken === "") {
            fail("single-role account login -> 200", "got " + response.status + " " + response.code);
        } else {
            rememberSession(singleToken);
            const singleDashboards = dashboardsForRoles(singleRoles);

            if (singleDashboards.length !== 1) {
                fail("single-role account has exactly one role", "roles: " + singleRoles.join(", "));
            } else {
                const own = singleDashboards[0];
                let other = "owner";
                if (own === "owner") {
                    other = "renter";
                }
                pass("single-role account login -> 200", maskEmail(singleEmail) + ", role: " + singleRoles.join(", "));

                if (response.data.redirectTo === own) {
                    pass("single-role login redirects straight to " + own);
                } else {
                    fail("single-role login redirects straight to " + own, "got " + response.data.redirectTo);
                }

                response = await callApi("GET", "/dashboard/" + own, { token: singleToken });
                expectResponse("GET /dashboard/" + own + " (own dashboard) -> 200", response, 200);

                response = await callApi("GET", "/dashboard/" + other, { token: singleToken });
                expectResponse("GET /dashboard/" + other + " (other dashboard) -> 403", response, 403, "ROLE_REQUIRED");

                response = await callApi("POST", "/dashboard/switch", { token: singleToken, body: { dashboard: other } });
                expectResponse("POST /dashboard/switch to " + other + " -> 403", response, 403, "ROLE_REQUIRED");

                if (own === "renter") {
                    response = await callApi("POST", "/vehicles", { token: singleToken, body: {} });
                    expectResponse("POST /vehicles as renter-only -> 403", response, 403, "ROLE_REQUIRED");

                    response = await callApi("GET", "/vehicles/mine", { token: singleToken });
                    expectResponse("GET /vehicles/mine as renter-only -> 403", response, 403, "ROLE_REQUIRED");
                } else {
                    skip("renter-only vehicle restrictions", "single-role account is an owner");
                }
            }

            // end this session
            response = await callApi("POST", "/auth/logout", { token: singleToken });
            if (expectResponse("POST /auth/logout (single-role account) -> 200", response, 200)) {
                forgetSession(singleToken);
            }
        }
    }

    // ===== 7. Refresh token =====
    section("7. Refresh token");

    response = await callApi("POST", "/auth/refresh", { body: {} });
    expectResponse("POST /auth/refresh with no refreshToken -> 400", response, 400, "VALIDATION_FAILED");

    response = await callApi("POST", "/auth/refresh", { body: { refreshToken: "not-a-real-refresh-token" } });
    expectResponse("POST /auth/refresh with garbage refreshToken -> 401", response, 401, "INVALID_REFRESH_TOKEN");

    response = await callApi("POST", "/auth/refresh", { body: { refreshToken: refreshToken } });
    let refreshed = false;
    if (response.status === 200 && response.data && response.data.session) {
        const newAccess = response.data.session.accessToken || "";
        const newRefresh = response.data.session.refreshToken || "";
        if (newAccess !== "" && newRefresh !== "") {
            refreshed = true;
            pass("POST /auth/refresh with valid refreshToken -> 200 + new tokens");

            if (newRefresh !== refreshToken) {
                pass("refresh returns a new (rotated) refresh token");
            } else {
                fail("refresh returns a new (rotated) refresh token", "same token returned");
            }

            // from now on use the new tokens (same session)
            forgetSession(accessToken);
            accessToken = newAccess;
            refreshToken = newRefresh;
            rememberSession(accessToken);
        }
    }
    if (!refreshed) {
        fail("POST /auth/refresh with valid refreshToken -> 200 + new tokens", "got " + response.status + " " + response.code);
    }

    if (refreshed) {
        response = await callApi("GET", "/auth/me", { token: accessToken });
        expectResponse("GET /auth/me with refreshed access token -> 200", response, 200);
    } else {
        skip("GET /auth/me with refreshed access token -> 200", "refresh failed");
    }

    // ===== 8. Logout (last, because it ends the session) =====
    section("8. Logout");

    response = await callApi("POST", "/auth/logout", { token: accessToken });
    const loggedOut = expectResponse("POST /auth/logout with valid token -> 200", response, 200);

    if (loggedOut) {
        forgetSession(accessToken);

        response = await callApi("GET", "/auth/me", { token: accessToken });
        expectResponse("GET /auth/me with token from ended session -> 401", response, 401, "INVALID_TOKEN");

        response = await callApi("GET", "/dashboard/owner", { token: accessToken });
        expectResponse("GET /dashboard/owner with token from ended session -> 401", response, 401, "INVALID_TOKEN");

        response = await callApi("POST", "/auth/refresh", { body: { refreshToken: refreshToken } });
        expectResponse("POST /auth/refresh after logout -> 401", response, 401, "INVALID_REFRESH_TOKEN");
    } else {
        skip("token rejected after logout", "logout failed");
        skip("refresh rejected after logout", "logout failed");
    }
}

// ---------------- run, clean up, summarise ----------------

async function main() {
    try {
        await runTests();
    } catch (error) {
        // print only the message, never request data
        fail("test runner crashed", String(error && error.message ? error.message : error));
    }

    // close any session this script opened but did not log out (e.g. after a crash)
    for (const token of openSessions.slice()) {
        await callApi("POST", "/auth/logout", { token: token });
        forgetSession(token);
    }

    // count results
    let passed = 0;
    let failed = 0;
    let skipped = 0;
    for (const result of results) {
        if (result.status === "PASS") {
            passed = passed + 1;
        } else if (result.status === "FAIL") {
            failed = failed + 1;
        } else {
            skipped = skipped + 1;
        }
    }

    console.log("");
    console.log("Summary: " + passed + " passed, " + failed + " failed, " + skipped + " skipped");

    if (failed > 0) {
        console.log("Failed tests:");
        for (const result of results) {
            if (result.status === "FAIL") {
                console.log("  - " + result.name);
            }
        }
        process.exitCode = 1;                                    // non-zero exit for CI
    }
}

main();