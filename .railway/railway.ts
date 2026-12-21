import { defineRailway, github, project, service } from "railway/iac";

// Panoptes Railway infrastructure. Seeders run every seed-*.mjs in a loop
// (Dockerfile.seeders -> docker/seeders-loop.sh) against Upstash Redis, so the
// only hard requirement is UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN,
// which are set as service variables (not committed here). Every other seeder
// key is optional: a missing key leaves its panel empty (PANOPTES_PLAN.md §5).
export default defineRailway(() => {
  const seeders = service("panoptes-seeders", {
    source: github("Eneja/panoptes", { branch: "main" }),
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "Dockerfile.seeders",
    },
    deploy: {
      // Near the Upstash Redis database (us-east) and the Vercel function
      // region (iad1), to keep Redis round-trips short.
      region: "us-east1",
    },
  });

  return project("panoptes", {
    resources: [seeders],
  });
});
