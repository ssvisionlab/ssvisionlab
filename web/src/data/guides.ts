import { DeploymentPlatform } from '../types';

export const DEPLOYMENT_PLATFORMS: DeploymentPlatform[] = [
  {
    id: 'cloudrun',
    name: 'Google Cloud Run (AI Studio)',
    iconName: 'cloud',
    description: 'Deploy as a secure containerized application that scales to zero when idle.',
    steps: [
      {
        title: 'Configure Your Build Script',
        description: 'Verify your package.json build script compiles Vite into the static dist directory or runs esbuild for your full-stack server.',
        fileName: 'package.json',
        fileContent: `{
  "scripts": {
    "dev": "vite --port=3000 --host=0.0.0.0",
    "build": "vite build",
    "preview": "vite preview"
  }
}`
      },
      {
        title: 'Create a Deployment Dockerfile',
        description: 'Add a Dockerfile in your workspace root to serve your static files or run your custom server in production.',
        fileName: 'Dockerfile',
        fileContent: `# Build stage
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Production stage
FROM node:20-alpine AS runner
WORKDIR /app
RUN npm install -g serve
COPY --from=builder /app/dist ./dist
EXPOSE 3000
CMD ["serve", "-s", "dist", "-l", "3000"]`
      },
      {
        title: 'Deploy via Google Cloud SDK',
        description: 'Run the standard gcloud command to compile, submit, and run your container instantly on Cloud Run.',
        command: 'gcloud run deploy --source . --port 3000 --allow-unauthenticated'
      },
      {
        title: 'Configure Secure Secrets',
        description: 'Ensure any server secrets (such as GEMINI_API_KEY) are mounted as environment variables in the Cloud Run service, never checked into git.',
        command: 'gcloud run services update --set-env-vars=GEMINI_API_KEY=your_key_here'
      }
    ]
  },
  {
    id: 'vercel',
    name: 'Vercel SPA',
    iconName: 'zap',
    description: 'Instant, zero-config deployment for serverless frontend applications with global CDN.',
    steps: [
      {
        title: 'Configure SPA Redirects',
        description: 'To support clean browser routing (like /dashboard) in client-only SPAs, create a vercel.json configuration in your root.',
        fileName: 'vercel.json',
        fileContent: `{
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ]
}`
      },
      {
        title: 'Install Vercel CLI',
        description: 'Deploy instantly from your terminal using Vercel CLI commands.',
        command: 'npm install -g vercel\nvercel login\nvercel'
      },
      {
        title: 'Setup Environment Secrets',
        description: 'Enter your non-sensitive or API key references in the Vercel Dashboard under Settings > Environment Variables.'
      }
    ]
  },
  {
    id: 'netlify',
    name: 'Netlify Static',
    iconName: 'globe',
    description: 'Continuous deployment with high-performance edge routing, form handling, and custom domains.',
    steps: [
      {
        title: 'Create Netlify Config',
        description: 'Define your build directory and asset redirect rules for correct SPA path resolution.',
        fileName: 'netlify.toml',
        fileContent: `[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200

[build]
  publish = "dist"
  command = "npm run build"`
      },
      {
        title: 'Deploy via CLI',
        description: 'Log in and push your build artifacts directly to Netlify from your local system.',
        command: 'npm install -g netlify-cli\nntl login\nntl deploy --prod'
      }
    ]
  },
  {
    id: 'docker',
    name: 'Custom Docker Container',
    iconName: 'container',
    description: 'Package your app as a reusable standard container for AWS, Azure, DigitalOcean or local host.',
    steps: [
      {
        title: 'Production Dockerfile (Nginx)',
        description: 'Create a multi-stage Dockerfile that builds the application and serves it via an optimized, lightweight Nginx web server.',
        fileName: 'Dockerfile',
        fileContent: `# Build environment
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# Production environment
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]`
      },
      {
        title: 'Lightweight Nginx Router',
        description: 'Configure Nginx to rewrite all asset requests to index.html for React SPA Router compliance.',
        fileName: 'nginx.conf',
        fileContent: `server {
    listen 80;
    server_name localhost;

    location / {
        root /usr/share/nginx/html;
        index index.html index.htm;
        try_files $uri $uri/ /index.html;
    }

    error_page 500 502 503 504 /50x.html;
    location = /50x.html {
        root /usr/share/nginx/html;
    }
}`
      },
      {
        title: 'Build and Run Container Locally',
        description: 'Build your image and run it on your local system to guarantee that production assets load properly.',
        command: 'docker build -t react-cloud-app .\ndocker run -p 8080:80 react-cloud-app'
      }
    ]
  }
];
