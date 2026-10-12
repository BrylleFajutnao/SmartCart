-- Runs once, on the first start of the MySQL container (empty data volume).
-- Creates the database used by `npm test` and gives the app user access to it.
CREATE DATABASE IF NOT EXISTS smartcart_test
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;

GRANT ALL PRIVILEGES ON smartcart_test.* TO 'smartcart'@'%';
