pipeline {
  agent any

  options {
    buildDiscarder(logRotator(numToKeepStr: '15'))
    disableConcurrentBuilds()
    timestamps()
  }

  environment {
    V2_BACKEND_IMAGE = 'v2-freshmart-backend'
    V2_IMAGE_TAG     = "v2.0.${env.BUILD_NUMBER}"
    V2_PORT          = '5002'
  }

  stages {
    stage('Checkout Backend-V2') {
      steps {
        checkout scm
      }
    }

    stage('Install & Syntax Build') {
      steps {
        sh 'npm ci'
        sh 'node -c src/server.js'
      }
    }

    stage('Unit & Integration Tests') {
      steps {
        sh 'npm test'
      }
    }

    stage('SAST & Dependency Audit') {
      steps {
        sh 'npm run lint'
        sh 'npm audit --audit-level=high || true'
        sh '''
          if command -v semgrep >/dev/null 2>&1; then
            semgrep --config .semgrep.yml --config p/javascript --config p/nodejs --error src
          else
            echo "[V2-SAST] Semgrep CLI not installed on Jenkins agent; skipping."
          fi
        '''
      }
    }

    stage('Build V2 Backend Docker Image') {
      steps {
        sh "docker build -t ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG} -t ${V2_BACKEND_IMAGE}:latest ."
      }
    }

    stage('Container Security Scan') {
      steps {
        sh '''
          if command -v trivy >/dev/null 2>&1; then
            trivy image --severity HIGH,CRITICAL --exit-code 0 ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG}
          else
            echo "[V2-SAST] Trivy not installed on Jenkins agent; skipping."
          fi
        '''
      }
    }

    stage('Deploy V2 Backend Container') {
      steps {
        sh """
          docker rm -f v2-freshmart-backend || true
          docker run -d --name v2-freshmart-backend --restart unless-stopped \
            -p ${V2_PORT}:5002 \
            -e NODE_ENV=production \
            -e PORT=5002 \
            ${V2_BACKEND_IMAGE}:${V2_IMAGE_TAG}
        """
      }
    }
  }

  post {
    success {
      echo "FreshmartBackend-V2 pipeline succeeded (${V2_IMAGE_TAG})"
    }
    failure {
      echo "FreshmartBackend-V2 pipeline failed."
    }
  }
}
