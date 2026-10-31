# 1. Front end
FROM node:22-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build -- --outDir /static

# 2. Spring Boot app
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml ./
RUN mvn -B -q dependency:go-offline
COPY src/ src/
COPY --from=web /static src/main/resources/static
RUN mvn -B -q package -DskipTests

# 3. Runtime, as an unprivileged user
FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/target/quorum-0.1.0.jar app.jar
RUN useradd --uid 10001 --no-create-home quorum
USER quorum
EXPOSE 8080
CMD ["java", "-jar", "app.jar"]
